-- AdaptIQ Supabase PostgreSQL Schema & Row Level Security
-- Apply in Supabase SQL Editor or via `supabase db push`.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Timestamp trigger helper
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. User profiles
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text not null default 'Learner'
    check (char_length(trim(display_name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles
  for delete
  to authenticated
  using ((select auth.uid()) = id);

-- ---------------------------------------------------------------------------
-- 2. User preferences
-- ---------------------------------------------------------------------------

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Learner'
    check (char_length(trim(display_name)) between 1 and 80),
  daily_study_goal_minutes integer not null default 30
    check (daily_study_goal_minutes in (15, 30, 45, 60)),
  study_reminders_enabled boolean not null default false,
  progress_notifications_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_user_preferences_updated_at on public.user_preferences;
create trigger set_user_preferences_updated_at
  before update on public.user_preferences
  for each row
  execute function public.set_updated_at();

alter table public.user_preferences enable row level security;

drop policy if exists "user_preferences_select_own" on public.user_preferences;
create policy "user_preferences_select_own"
  on public.user_preferences
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_preferences_insert_own" on public.user_preferences;
create policy "user_preferences_insert_own"
  on public.user_preferences
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_preferences_update_own" on public.user_preferences;
create policy "user_preferences_update_own"
  on public.user_preferences
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_preferences_delete_own" on public.user_preferences;
create policy "user_preferences_delete_own"
  on public.user_preferences
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 3. Assessment attempts & question responses
-- ---------------------------------------------------------------------------

create table if not exists public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_attempt_id text not null check (char_length(trim(client_attempt_id)) > 0),
  assessment_id text not null check (char_length(trim(assessment_id)) > 0),
  assessment_title text not null check (char_length(trim(assessment_title)) > 0),
  completed_at timestamptz not null,
  duration_seconds double precision not null check (duration_seconds >= 0),
  total_questions integer not null check (total_questions >= 0),
  answered_questions integer not null check (answered_questions >= 0),
  correct_count integer not null check (correct_count >= 0),
  overall_score double precision not null check (overall_score >= 0 and overall_score <= 100),
  earned_weighted_score double precision not null check (earned_weighted_score >= 0),
  maximum_weighted_score double precision not null
    check (maximum_weighted_score >= 0 and earned_weighted_score <= maximum_weighted_score),
  topic_breakdown jsonb not null,
  created_at timestamptz not null default now(),
  constraint assessment_attempts_user_client_id_unique unique (user_id, client_attempt_id)
);

create index if not exists assessment_attempts_user_completed_idx
  on public.assessment_attempts (user_id, completed_at asc);

alter table public.assessment_attempts enable row level security;

drop policy if exists "assessment_attempts_select_own" on public.assessment_attempts;
create policy "assessment_attempts_select_own"
  on public.assessment_attempts
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "assessment_attempts_insert_own" on public.assessment_attempts;
create policy "assessment_attempts_insert_own"
  on public.assessment_attempts
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "assessment_attempts_update_own" on public.assessment_attempts;
create policy "assessment_attempts_update_own"
  on public.assessment_attempts
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "assessment_attempts_delete_own" on public.assessment_attempts;
create policy "assessment_attempts_delete_own"
  on public.assessment_attempts
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.assessment_responses (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.assessment_attempts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id text not null check (char_length(trim(question_id)) > 0),
  topic_id text not null check (char_length(trim(topic_id)) > 0),
  selected_option_index integer null check (selected_option_index is null or selected_option_index >= 0),
  is_correct boolean not null,
  earned_score double precision not null check (earned_score >= 0),
  max_score double precision not null check (max_score >= 0 and earned_score <= max_score),
  created_at timestamptz not null default now(),
  constraint assessment_responses_attempt_question_unique unique (attempt_id, question_id)
);

create index if not exists assessment_responses_user_attempt_idx
  on public.assessment_responses (user_id, attempt_id);

alter table public.assessment_responses enable row level security;

drop policy if exists "assessment_responses_select_own" on public.assessment_responses;
create policy "assessment_responses_select_own"
  on public.assessment_responses
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "assessment_responses_insert_own" on public.assessment_responses;
create policy "assessment_responses_insert_own"
  on public.assessment_responses
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "assessment_responses_update_own" on public.assessment_responses;
create policy "assessment_responses_update_own"
  on public.assessment_responses
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "assessment_responses_delete_own" on public.assessment_responses;
create policy "assessment_responses_delete_own"
  on public.assessment_responses
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 4. Cognitive Fingerprint snapshots
-- ---------------------------------------------------------------------------

create table if not exists public.cognitive_fingerprints (
  user_id uuid primary key references auth.users (id) on delete cascade,
  overall_mastery double precision null
    check (overall_mastery is null or (overall_mastery >= 0 and overall_mastery <= 100)),
  topics_with_evidence integer not null default 0 check (topics_with_evidence >= 0),
  total_answered_questions integer not null default 0 check (total_answered_questions >= 0),
  topics jsonb not null default '[]'::jsonb,
  last_updated timestamptz null,
  updated_at timestamptz not null default now()
);

drop trigger if exists set_cognitive_fingerprints_updated_at on public.cognitive_fingerprints;
create trigger set_cognitive_fingerprints_updated_at
  before update on public.cognitive_fingerprints
  for each row
  execute function public.set_updated_at();

alter table public.cognitive_fingerprints enable row level security;

drop policy if exists "cognitive_fingerprints_select_own" on public.cognitive_fingerprints;
create policy "cognitive_fingerprints_select_own"
  on public.cognitive_fingerprints
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "cognitive_fingerprints_insert_own" on public.cognitive_fingerprints;
create policy "cognitive_fingerprints_insert_own"
  on public.cognitive_fingerprints
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "cognitive_fingerprints_update_own" on public.cognitive_fingerprints;
create policy "cognitive_fingerprints_update_own"
  on public.cognitive_fingerprints
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "cognitive_fingerprints_delete_own" on public.cognitive_fingerprints;
create policy "cognitive_fingerprints_delete_own"
  on public.cognitive_fingerprints
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 5. Adaptive study plans
-- ---------------------------------------------------------------------------

create table if not exists public.adaptive_study_plans (
  user_id uuid primary key references auth.users (id) on delete cascade,
  daily_goal_minutes integer not null default 30
    check (daily_goal_minutes in (15, 30, 45, 60)),
  recommendations jsonb not null default '[]'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  generated_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_adaptive_study_plans_updated_at on public.adaptive_study_plans;
create trigger set_adaptive_study_plans_updated_at
  before update on public.adaptive_study_plans
  for each row
  execute function public.set_updated_at();

alter table public.adaptive_study_plans enable row level security;

drop policy if exists "adaptive_study_plans_select_own" on public.adaptive_study_plans;
create policy "adaptive_study_plans_select_own"
  on public.adaptive_study_plans
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "adaptive_study_plans_insert_own" on public.adaptive_study_plans;
create policy "adaptive_study_plans_insert_own"
  on public.adaptive_study_plans
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "adaptive_study_plans_update_own" on public.adaptive_study_plans;
create policy "adaptive_study_plans_update_own"
  on public.adaptive_study_plans
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "adaptive_study_plans_delete_own" on public.adaptive_study_plans;
create policy "adaptive_study_plans_delete_own"
  on public.adaptive_study_plans
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 6. Automatic profile + default preferences provisioning on user signup
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  initial_name text;
begin
  initial_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    'Learner'
  );

  if char_length(initial_name) > 80 then
    initial_name := left(initial_name, 80);
  end if;

  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, initial_name)
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id, display_name)
  values (new.id, initial_name)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();
