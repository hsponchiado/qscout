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
