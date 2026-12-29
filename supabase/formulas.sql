-- Run once in the Supabase SQL editor so signed-in users can save formulas.
create table if not exists public.formulas (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id      text not null check (char_length(id) <= 64),
  name    text not null check (char_length(name) <= 80),
  expr    text not null check (char_length(expr) <= 300),
  primary key (user_id, id)
);
alter table public.formulas enable row level security;
create policy "own formulas" on public.formulas
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
