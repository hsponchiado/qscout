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
alter table profiles add column if not exists deadline_reminders_enabled boolean not null default true;
alter table profiles add column if not exists profile_nudge_emails_enabled boolean not null default true;
alter table profiles add column if not exists tour_seen_home boolean not null default false;
alter table profiles add column if not exists tour_seen_scholarships boolean not null default false;
alter table profiles add column if not exists seen_match_ids text[] not null default '{}';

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

-- Chat assistant retrieval (RAG). One embedding per award, written by the
-- scrape cron (gemini-embedding-001, 768 dims). embedded_text_hash is the
-- SHA-256 of the embedded text, so the cron only re-embeds changed awards.
-- Vectors hold only public award text, so the existing public-read policy covers them.
create extension if not exists vector with schema extensions;
alter table scholarships add column if not exists embedding extensions.vector(768);
alter table scholarships add column if not exists embedded_text_hash text;

-- No vector index: ~200 rows, a sequential scan is fast. Add HNSW if the
-- catalogue grows into the thousands.
create or replace function match_scholarships(query_embedding extensions.vector(768), match_count int)
returns table (id text, similarity float)
language sql stable
set search_path = public, extensions
as $$
  select s.id, 1 - (s.embedding <=> query_embedding) as similarity
  from scholarships s
  where s.is_active and s.embedding is not null
  order by s.embedding <=> query_embedding
  limit match_count;
$$;
-- Only the service-role client calls this; keep it off the public API.
revoke execute on function match_scholarships(extensions.vector, int) from public, anon, authenticated;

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
