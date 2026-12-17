-- Studybox: tables and privacy rules.
-- Every row belongs to one person, and the rules below let nobody else read or change it.

create table public.dictionaries (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         text not null check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  title      text not null check (char_length(title) between 1 and 80),
  language   text not null check (language in ('Python', 'R', 'SQL', 'Java', 'C')),
  color      text not null check (color ~ '^#[0-9a-f]{6}$'),
  setup      text not null default '' check (char_length(setup) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.entries (
  user_id     uuid not null default auth.uid(),
  dict_id     text not null,
  id          text not null check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  name        text not null check (char_length(name) between 1 and 200),
  category    text not null default 'Uncategorised' check (char_length(category) <= 100),
  syntax      text not null default '' check (char_length(syntax) <= 5000),
  description text not null default '' check (char_length(description) <= 20000),
  keywords    text[] not null default '{}' check (cardinality(keywords) <= 50),
  examples    jsonb not null default '[]'
              check (jsonb_typeof(examples) = 'array' and pg_column_size(examples) <= 300000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, dict_id, id),
  foreign key (user_id, dict_id) references public.dictionaries (user_id, id) on delete cascade
);

alter table public.dictionaries enable row level security;
alter table public.entries enable row level security;

create policy "own dictionaries" on public.dictionaries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own entries" on public.entries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.dictionaries, public.entries from anon, authenticated;
grant select, insert, update, delete on public.dictionaries, public.entries to authenticated;

-- A ceiling per account, so one person cannot fill the database.
create function public.enforce_quota() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'dictionaries' then
    if (select count(*) from public.dictionaries where user_id = new.user_id) > 50 then
      raise exception 'An account can hold up to 50 dictionaries';
    end if;
  elsif (select count(*) from public.entries where user_id = new.user_id) > 5000 then
    raise exception 'An account can hold up to 5000 entries';
  end if;
  return null;
end $$;
create trigger dictionaries_quota after insert on public.dictionaries
  for each row execute function public.enforce_quota();
create trigger entries_quota after insert on public.entries
  for each row execute function public.enforce_quota();

-- Lets a signed-in person delete their own account and, through the cascades, all their data.
create function public.delete_my_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Feedback from the About page. Anyone can send a message; nobody can read them through the site.
-- Read them in the Supabase dashboard (Table Editor -> feedback).
create table public.feedback (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id    uuid default auth.uid() references auth.users (id) on delete set null,
  message    text not null check (char_length(btrim(message)) between 1 and 2000),
  contact    text not null default '' check (char_length(contact) <= 200),
  page       text not null default '' check (char_length(page) <= 200)
);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
grant insert (message, contact, page) on public.feedback to anon, authenticated;
create policy "anyone can send feedback" on public.feedback for insert to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));

-- A ceiling on how many messages arrive per hour, so the table cannot be flooded.
create function public.limit_feedback() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.feedback where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Too much feedback right now. Please try again later.';
  end if;
  return new;
end $$;
revoke all on function public.limit_feedback() from public, anon, authenticated;
create trigger feedback_limit before insert on public.feedback
  for each row execute function public.limit_feedback();
