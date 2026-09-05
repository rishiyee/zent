-- A transaction's merchant and payee are one concept. Keep transaction details
-- in description/notes and use merchant_name as the canonical payee field.
alter table public.transactions
  add column if not exists merchant_name text;

create index if not exists transactions_user_merchant_name_idx
  on public.transactions (user_id, lower(merchant_name))
  where merchant_name is not null and btrim(merchant_name) <> '';
