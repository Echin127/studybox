# Studybox

Free study tools for university students: keep your own reference for how things work, explore the maths behind your units, and revise for closed-book or paper tests.

Live site: https://studybox-sand.vercel.app

## Tools

| Tool | What it does |
|-|-|
| Programming Guides | Your own searchable dictionary of functions and commands, with runnable examples in Python, R, SQL, Java, C and Git |
| Curve Workshop | Plots probability distributions, finds probabilities and cut-offs, and shows correlation |
| EDA Tool | Cleans and plots a CSV file, and shows the matching R code |
| SQL Join Visualiser | Shows which rows INNER, LEFT, RIGHT and FULL joins keep |
| Citation Builder | Builds IEEE and APA 7 references |
| Uncertainty Calculator | Propagates measurement uncertainty, with working and derivations |

Each tool has a Help button.

## Git guides

Git examples run in a practice terminal that imitates common Git commands. It does not touch your computer or GitHub.

- **Base Repo** shows the practice project that examples start from.
- **Set Up Repo** gives one entry its own files. Add them by hand, start from the base repo, copy another entry's, or generate them with AI.
- **Git Directory** shows the repo before and after an example.

A custom repo has one commit on `main`. Examples that need the `new-feature` branch should use the base repo.

## Accounts

Accounts are optional. Without one, guides and saved formulas stay in your browser. Use **Export Guide** to back up a guide.

## Run it locally

```
python serve.py
```

Then open http://localhost:8792.

## Set up accounts

1. Create a Supabase project.
2. In the SQL editor, run `supabase/schema.sql`, `supabase/formulas.sql` and `supabase/repo-layouts.sql`.
3. Allow Git guides to be saved:

```sql
alter table public.dictionaries drop constraint dictionaries_language_check;
alter table public.dictionaries add constraint dictionaries_language_check
  check (language in ('Python', 'R', 'SQL', 'Java', 'C', 'Git'));
```

4. Put the project URL and publishable key in `config.js`. Never put a secret key there.

## Set up AI generation

1. Deploy `supabase/functions/repo-layout`.
2. Add your OpenRouter key as the Edge Function secret `OPENROUTER_API_KEY`.
3. Allow your account, using its id from Authentication, then Users:

```sql
insert into public.ai_users (user_id) values ('<account id>');
```

It uses the free model `google/gemma-4-26b-a4b-it:free`, which can refuse requests when busy. Your examples and description are sent to OpenRouter and the model provider.

## Changes

See [CHANGELOG.md](CHANGELOG.md).
