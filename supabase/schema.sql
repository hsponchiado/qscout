create extension if not exists "uuid-ossp";

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  university text not null,
  program text,
  year_of_study smallint,
  career_interests text[] default '{}',
  skills text[] default '{}',
  excluded_types text[] default '{}',
  created_at timestamptz default now()
);

alter table profiles add column if not exists display_name text;
alter table profiles add column if not exists study_stage text;
alter table profiles add column if not exists academic_standing text;
alter table profiles add column if not exists financial_need text;
alter table profiles add column if not exists residency text;
alter table profiles add column if not exists eligibility_groups text[] default '{}';
alter table profiles add column if not exists funding_amount text;
alter table profiles add column if not exists application_effort text;
alter table profiles add column if not exists deadline_reminders_enabled boolean not null default true;
alter table profiles add column if not exists profile_nudge_emails_enabled boolean not null default true;

create table opportunities (
  id uuid primary key default uuid_generate_v4(),
  title text not null,
  organization text not null,
  category text not null,
  description text not null,
  source_url text unique not null,
  deadline timestamptz,
  tags text[] default '{}',
  created_at timestamptz default now()
);

-- Shared public catalogue with no per-user owner column: readable by anyone,
-- writable only via the service-role key (which bypasses RLS), so no
-- insert/update/delete policy is defined here.
alter table opportunities enable row level security;
create policy "anyone can read opportunities" on opportunities for select using (true);

create table opportunity_feedback (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references profiles(id) on delete cascade,
  opportunity_id uuid not null references opportunities(id) on delete cascade,
  action text not null check (action in ('saved','dismissed','applied','more_like_this')),
  created_at timestamptz default now(),
  unique(user_id, opportunity_id, action)
);

alter table profiles enable row level security;
alter table opportunity_feedback enable row level security;
create policy "users manage own profile" on profiles for all using (auth.uid() = id);
create policy "users manage own feedback" on opportunity_feedback for all using (auth.uid() = user_id);

create table saved_scholarships (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references profiles(id) on delete cascade,
  award_kind text not null check (award_kind in ('static','catalogue')),
  award_id text not null,
  created_at timestamptz default now(),
  unique(user_id, award_kind, award_id)
);
alter table saved_scholarships enable row level security;
create policy "users manage own saved scholarships" on saved_scholarships for all using (auth.uid() = user_id);
alter table saved_scholarships add column if not exists reminder_sent_at timestamptz;
alter table saved_scholarships add column if not exists application_status text not null default 'not-started'
  check (application_status in ('not-started','in-progress','submitted','awarded','not-awarded'));
alter table saved_scholarships add column if not exists application_status_updated_at timestamptz;

create or replace function public.enforce_queensu_email()
returns trigger as $$
begin
  if new.email is not null and new.email !~* '@queensu\.ca$' then
    raise exception 'Only @queensu.ca email addresses can register for QScout.';
  end if;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists enforce_queensu_email_before_insert on auth.users;
create trigger enforce_queensu_email_before_insert
  before insert on auth.users
  for each row execute function public.enforce_queensu_email();

create table scholarships (
  id text primary key,                  -- same deterministic slug already used as CatalogueAward.id
  section text not null,
  title text not null,
  details text not null,
  source_url text not null,
  source_label text not null,
  application_required boolean not null,
  audience text,
  is_active boolean not null default true,
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Shared public catalogue with no per-user owner column: readable by anyone,
-- writable only via the service-role key (the scrape cron), so no
-- insert/update/delete policy is defined here — matches the `opportunities` pattern.
alter table scholarships enable row level security;
create policy "scholarships are publicly readable" on scholarships for select using (true);

-- Server-only counter backing app-level throttling of pre-auth actions (signup/resend
-- OTP requests) that Supabase's own per-identifier cooldown doesn't fully cover once
-- custom SMTP is in use. No owner column and no legitimate client-side use, so RLS
-- denies everyone; only the service-role client (which bypasses RLS entirely) ever
-- reads or writes it, via the check_auth_throttle() function below.
create table auth_throttle (
  identifier text primary key,
  attempt_count integer not null default 1,
  window_start timestamptz not null default now()
);
alter table auth_throttle enable row level security;
create policy "auth_throttle is server-only, no direct client access" on auth_throttle for all using (false);

-- Atomic check-and-increment: resets the counter if the window has elapsed, otherwise
-- increments it, and reports whether the caller is still within `p_limit` for the
-- current window. Single upsert statement so concurrent requests can't race past the
-- limit the way a separate select-then-update from application code could.
--
-- Deliberately NOT `security definer`: it runs with the caller's own privileges, so
-- the table's `using (false)` policy above still applies when this function is
-- invoked. That's the actual security boundary -- only the service-role client (used
-- exclusively by app/api/auth/check-otp-throttle/route.ts) can successfully write a
-- row; a direct anon/authenticated call to this RPC (Postgres auto-exposes it via
-- PostgREST, so nothing stops the call itself) fails on the underlying insert instead
-- of succeeding. Adding `security definer` here would let anyone reset or pollute the
-- counters directly, defeating the whole point.
create or replace function check_auth_throttle(p_identifier text, p_limit int, p_window_seconds int)
returns table(allowed boolean, retry_after_seconds int) as $$
declare
  v_count int;
  v_window_start timestamptz;
  v_now timestamptz := now();
begin
  insert into auth_throttle (identifier, attempt_count, window_start)
  values (p_identifier, 1, v_now)
  on conflict (identifier) do update
    set attempt_count = case when auth_throttle.window_start < v_now - (p_window_seconds || ' seconds')::interval
                          then 1
                          else auth_throttle.attempt_count + 1
                        end,
        window_start = case when auth_throttle.window_start < v_now - (p_window_seconds || ' seconds')::interval
                          then v_now
                          else auth_throttle.window_start
                        end
  returning auth_throttle.attempt_count, auth_throttle.window_start into v_count, v_window_start;

  if v_count > p_limit then
    return query select false, greatest(0, p_window_seconds - extract(epoch from (v_now - v_window_start))::int);
  else
    return query select true, 0;
  end if;
end;
$$ language plpgsql;

create table feedback_posts (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  title text not null check (char_length(title) between 1 and 200),
  description text check (description is null or char_length(description) <= 4000),
  upvote_count integer not null default 0,
  created_at timestamptz default now(),
  deleted_at timestamptz
);
alter table feedback_posts enable row level security;
create policy "users insert own feedback posts" on feedback_posts for insert with check (auth.uid() = user_id);
create policy "users soft-delete own feedback posts" on feedback_posts for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "signed-in users read non-deleted feedback posts" on feedback_posts for select using (auth.uid() is not null and deleted_at is null);

create or replace function public.set_feedback_post_author_name()
returns trigger as $$
begin
  new.author_name := coalesce(nullif(initcap((select display_name from profiles where id = new.user_id)), ''), 'A QScout student');
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists set_feedback_post_author_name_trigger on feedback_posts;
create trigger set_feedback_post_author_name_trigger
  before insert on feedback_posts
  for each row execute function public.set_feedback_post_author_name();

create or replace function public.lock_feedback_post_upvote_count()
returns trigger as $$
begin
  if pg_trigger_depth() = 1 and new.upvote_count is distinct from old.upvote_count then
    new.upvote_count := old.upvote_count;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists lock_feedback_post_upvote_count_trigger on feedback_posts;
create trigger lock_feedback_post_upvote_count_trigger
  before update on feedback_posts
  for each row execute function public.lock_feedback_post_upvote_count();

create table feedback_votes (
  id uuid primary key default uuid_generate_v4(),
  post_id uuid not null references feedback_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz default now(),
  unique(post_id, user_id)
);
alter table feedback_votes enable row level security;
create policy "users view own feedback votes" on feedback_votes for select using (auth.uid() = user_id);
create policy "users cast own feedback votes" on feedback_votes for insert with check (auth.uid() = user_id);
create policy "users retract own feedback votes" on feedback_votes for delete using (auth.uid() = user_id);

create or replace function public.sync_feedback_post_upvote_count()
returns trigger as $$
begin
  if (tg_op = 'INSERT') then
    update feedback_posts set upvote_count = upvote_count + 1 where id = new.post_id;
    return new;
  elsif (tg_op = 'DELETE') then
    update feedback_posts set upvote_count = upvote_count - 1 where id = old.post_id;
    return old;
  end if;
  return null;
end;
$$ language plpgsql security definer;

drop trigger if exists sync_feedback_post_upvote_count_trigger on feedback_votes;
create trigger sync_feedback_post_upvote_count_trigger
  after insert or delete on feedback_votes
  for each row execute function public.sync_feedback_post_upvote_count();
