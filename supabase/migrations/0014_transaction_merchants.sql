-- Keep the normalized merchant separate from the bank-provided transaction text.
alter table public.transactions
  add column if not exists merchant_name text;

create index if not exists transactions_user_merchant_name_idx
  on public.transactions (user_id, merchant_name)
  where merchant_name is not null;
