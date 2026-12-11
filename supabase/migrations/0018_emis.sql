-- EMI (equated monthly installment) management.
-- kind = 'loan': account_id is a loan account (balance = outstanding principal);
--   each installment is paid from payment_account_id (null = cash) and only the
--   principal part reduces the loan balance.
-- kind = 'card': account_id is a credit card account; each installment is charged
--   to the card. payment_account_id is unused.
create table emis (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null,
  kind text not null check (kind in ('loan', 'card')),
  account_id uuid not null references accounts(id) on delete cascade,
  payment_account_id uuid references accounts(id) on delete set null,
  principal numeric(14, 2) not null check (principal > 0),
  annual_rate numeric(6, 3) not null default 0 check (annual_rate >= 0 and annual_rate < 100),
  tenure_months smallint not null check (tenure_months between 1 and 600),
  emi_amount numeric(14, 2) not null check (emi_amount > 0),
  first_due_date date not null,
  installments_paid smallint not null default 0 check (installments_paid >= 0),
  outstanding_principal numeric(14, 2) not null check (outstanding_principal >= 0),
  category text,
  status text not null default 'active' check (status in ('active', 'paused', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (installments_paid <= tenure_months)
);

create index emis_user_status_idx on emis (user_id, status);
create index emis_account_idx on emis (account_id);
create index emis_payment_account_idx on emis (payment_account_id);

-- One row per installment posted to the ledger.
create table emi_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  emi_id uuid not null references emis(id) on delete cascade,
  installment_no smallint not null,
  due_date date not null,
  amount numeric(14, 2) not null,
  principal_part numeric(14, 2) not null,
  interest_part numeric(14, 2) not null,
  transaction_id uuid references transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (emi_id, installment_no)
);

create index emi_payments_transaction_idx on emi_payments (transaction_id);

alter table emis enable row level security;
alter table emi_payments enable row level security;

create policy "Users manage their own emis" on emis
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "Users manage their own emi payments" on emi_payments
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Posts every installment that has fallen due (up to p_today) for the caller's
-- active EMIs. Interest is charged monthly on the outstanding principal; the final
-- installment clears whatever principal is left. Returns the number posted.
create or replace function materialize_due_emis(p_today date)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  e emis%rowtype;
  due date;
  n integer;
  paid integer;
  outstanding numeric(14, 2);
  interest numeric(14, 2);
  principal_part numeric(14, 2);
  installment numeric(14, 2);
  txn_id uuid;
  posted_for_emi integer;
  generated integer := 0;
  pay_category account_category;
begin
  if p_today < current_date - 1 or p_today > current_date + 1 then
    raise exception 'Materialization date must be the user''s current local date';
  end if;

  for e in
    select * from emis
    where user_id = auth.uid() and status = 'active' and installments_paid < tenure_months
    order by id
    for update
  loop
    paid := e.installments_paid;
    outstanding := e.outstanding_principal;
    posted_for_emi := 0;

    loop
      exit when paid >= e.tenure_months or posted_for_emi >= 24;
      due := (e.first_due_date + make_interval(months => paid))::date;
      exit when due > p_today;

      n := paid + 1;
      interest := round(outstanding * e.annual_rate / 1200, 2);
      if n = e.tenure_months or e.emi_amount - interest >= outstanding then
        principal_part := outstanding;
      else
        principal_part := greatest(e.emi_amount - interest, 0);
      end if;
      installment := principal_part + interest;

      if installment > 0 then
        insert into transactions (
          user_id, date, description, category, account_id, type, amount, status, source, notes
        ) values (
          e.user_id, due, e.name, coalesce(e.category, 'EMI'),
          case when e.kind = 'loan' then e.payment_account_id else e.account_id end,
          'expense', installment, 'pending', 'manual',
          format('EMI %s of %s', n, e.tenure_months)
        ) returning id into txn_id;

        if e.kind = 'loan' then
          if e.payment_account_id is not null then
            select category into pay_category from accounts where id = e.payment_account_id for update;
            update accounts
            set balance = balance + case when pay_category in ('credit-card', 'loan') then installment else -installment end,
                last_updated = p_today
            where id = e.payment_account_id;
          end if;
          update accounts
          set balance = greatest(balance - principal_part, 0), last_updated = p_today
          where id = e.account_id;
        else
          update accounts
          set balance = balance + installment, last_updated = p_today
          where id = e.account_id;
        end if;

        insert into emi_payments (
          user_id, emi_id, installment_no, due_date, amount, principal_part, interest_part, transaction_id
        ) values (
          e.user_id, e.id, n, due, installment, principal_part, interest, txn_id
        );
        generated := generated + 1;
      end if;

      outstanding := outstanding - principal_part;
      paid := n;
      posted_for_emi := posted_for_emi + 1;
    end loop;

    if paid <> e.installments_paid then
      update emis
      set installments_paid = paid,
          outstanding_principal = outstanding,
          status = case when paid >= tenure_months then 'closed' else status end,
          updated_at = now()
      where id = e.id;
    end if;
  end loop;

  return generated;
end;
$$;
