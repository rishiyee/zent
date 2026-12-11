-- A default category per merchant. New transactions for a merchant pick up this
-- category automatically (ahead of keyword rules), so users only categorize a
-- merchant once. Category stays free text, matching transactions.category.
create table merchant_categories (
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  merchant_key text not null,
  merchant_name text not null,
  category text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, merchant_key)
);

alter table merchant_categories enable row level security;

create policy "Users manage their own merchant categories" on merchant_categories
  for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
