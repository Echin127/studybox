-- Run once: per-entry practice repos, and the list of accounts allowed to use the AI.
alter table public.entries add column if not exists repo jsonb
  check (repo is null or (jsonb_typeof(repo) = 'object' and pg_column_size(repo) <= 200000));

create table if not exists public.ai_users (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.ai_users enable row level security;
revoke all on public.ai_users from anon, authenticated;
-- To allow an account: insert into public.ai_users (user_id) values ('<the account id>');
