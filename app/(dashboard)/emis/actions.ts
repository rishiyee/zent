"use server"

import { revalidatePath } from "next/cache"

import { amortizationSchedule, EmiKind, EmiStatus } from "@/lib/emis"
import { toDbAccountId } from "@/lib/data/transactions"
import { createClient } from "@/lib/supabase/server"

async function authenticatedClient() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) throw new Error("Unauthorized")
  return supabase
}

type SupabaseClient = Awaited<ReturnType<typeof createClient>>

/**
 * Adds installments that were paid before the EMI was tracked (1..installments_paid)
 * to the ledger as reviewed history. Balances are left alone: the account balances
 * the user entered already reflect these payments. Returns how many were added.
 */
async function recordPaidInstallments(supabase: SupabaseClient, emiId: string) {
  const [{ data: emi, error: emiError }, { data: existing, error: existingError }] = await Promise.all([
    supabase.from("emis").select("*").eq("id", emiId).single(),
    supabase.from("emi_payments").select("installment_no").eq("emi_id", emiId),
  ])
  if (emiError) throw emiError
  if (existingError) throw existingError

  const posted = new Set((existing ?? []).map((row) => row.installment_no as number))
  const missing = amortizationSchedule({
    principal: Number(emi.principal),
    annualRate: Number(emi.annual_rate),
    tenureMonths: emi.tenure_months,
    emiAmount: Number(emi.emi_amount),
    firstDueDate: emi.first_due_date,
  }).filter((row) => row.installmentNo <= emi.installments_paid && !posted.has(row.installmentNo))
  if (!missing.length) return 0

  const { data: transactions, error: transactionError } = await supabase
    .from("transactions")
    .insert(
      missing.map((row) => ({
        date: row.dueDate,
        description: emi.name,
        category: emi.category ?? "EMI",
        account_id: emi.kind === "loan" ? emi.payment_account_id : emi.account_id,
        type: "expense" as const,
        amount: row.amount,
        status: "reviewed" as const,
        source: "manual" as const,
        notes: `EMI ${row.installmentNo} of ${emi.tenure_months}`,
      }))
    )
    .select("id")
  if (transactionError) throw transactionError

  const { error: paymentError } = await supabase.from("emi_payments").insert(
    missing.map((row, index) => ({
      emi_id: emiId,
      installment_no: row.installmentNo,
      due_date: row.dueDate,
      amount: row.amount,
      principal_part: row.principalPart,
      interest_part: row.interestPart,
      transaction_id: transactions[index].id,
    }))
  )
  if (paymentError) {
    await supabase.from("transactions").delete().in("id", transactions.map((t) => t.id))
    throw paymentError
  }
  return missing.length
}

function revalidateEmis() {
  revalidatePath("/emis")
  revalidatePath("/accounts")
  revalidatePath("/credit-cards")
  revalidatePath("/transactions")
  revalidatePath("/")
}

export type EmiInput = {
  name: string
  kind: EmiKind
  /** Existing loan / credit card account. For a loan, null creates a new loan account. */
  accountId: string | null
  /** Loan only: account installments are paid from ("CASH" = untracked). */
  paymentAccountId: string
  principal: number
  annualRate: number
  tenureMonths: number
  emiAmount: number
  firstDueDate: string
  installmentsPaid: number
  /** Also add the already-paid installments to transactions. */
  recordPaidInstallments: boolean
  category: string | null
}

/** Validates EMI terms and works out the principal still owed after the paid installments. */
function checkTerms(input: EmiInput) {
  const name = input.name.trim()
  if (!name) throw new Error("Name is required")
  if (!(input.principal > 0)) throw new Error("Loan amount must be more than zero")
  if (!(input.emiAmount > 0)) throw new Error("EMI amount must be more than zero")
  if (!Number.isInteger(input.tenureMonths) || input.tenureMonths < 1 || input.tenureMonths > 600) {
    throw new Error("Tenure must be between 1 and 600 months")
  }
  if (input.annualRate < 0 || input.annualRate >= 100) throw new Error("Interest rate looks wrong")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.firstDueDate)) throw new Error("First EMI date is required")
  if (input.kind === "card" && !input.accountId) throw new Error("Choose the credit card")
  const installmentsPaid = Math.min(Math.max(0, Math.trunc(input.installmentsPaid)), input.tenureMonths)
  const schedule = amortizationSchedule(input)
  const outstanding = installmentsPaid ? schedule[installmentsPaid - 1].balanceAfter : input.principal
  return { name, installmentsPaid, outstanding }
}

export async function addEmi(input: EmiInput) {
  const { name, installmentsPaid, outstanding } = checkTerms(input)

  const supabase = await authenticatedClient()
  let accountId = input.accountId
  let createdAccountId: string | null = null

  if (input.kind === "loan" && !accountId) {
    const { data, error } = await supabase
      .from("accounts")
      .insert({
        name,
        category: "loan",
        source: "manual",
        balance: outstanding,
        last_updated: new Date().toISOString().slice(0, 10),
      })
      .select("id")
      .single()
    if (error) throw error
    accountId = data.id
    createdAccountId = data.id
  }

  const paymentAccountId = input.kind === "loan" ? toDbAccountId(input.paymentAccountId) : null
  if (paymentAccountId && paymentAccountId === accountId) {
    throw new Error("Pay the EMI from a different account than the loan itself")
  }

  const { data: created, error } = await supabase.from("emis").insert({
    name,
    kind: input.kind,
    account_id: accountId,
    payment_account_id: paymentAccountId,
    principal: input.principal,
    annual_rate: input.annualRate,
    tenure_months: input.tenureMonths,
    emi_amount: input.emiAmount,
    first_due_date: input.firstDueDate,
    installments_paid: installmentsPaid,
    outstanding_principal: outstanding,
    category: input.category,
    status: installmentsPaid >= input.tenureMonths ? "closed" : "active",
  }).select("id").single()
  if (error) {
    if (createdAccountId) await supabase.from("accounts").delete().eq("id", createdAccountId)
    throw error
  }

  if (input.recordPaidInstallments && installmentsPaid > 0) {
    await recordPaidInstallments(supabase, created.id)
  }

  revalidateEmis()
}

/** Adds an existing EMI's already-paid installments to transactions. */
export async function addPaidInstallmentsToTransactions(id: string) {
  const supabase = await authenticatedClient()
  const count = await recordPaidInstallments(supabase, id)
  revalidateEmis()
  return count
}

/**
 * Updates every detail of an EMI. What's still owed is recalculated from the new
 * terms; installments already in transactions are kept. For a loan whose account
 * didn't change, the loan account balance moves by the change in what's owed.
 */
export async function updateEmi(id: string, input: EmiInput) {
  const { name, installmentsPaid, outstanding } = checkTerms(input)
  const supabase = await authenticatedClient()

  const [{ data: existing, error: fetchError }, { data: posted, error: postedError }] = await Promise.all([
    supabase.from("emis").select("kind, account_id, outstanding_principal, status").eq("id", id).single(),
    supabase.from("emi_payments").select("installment_no").eq("emi_id", id),
  ])
  if (fetchError) throw fetchError
  if (postedError) throw postedError
  if (input.kind !== existing.kind) throw new Error("An EMI's type can't be changed")

  const postedThrough = Math.max(0, ...(posted ?? []).map((row) => row.installment_no as number))
  if (installmentsPaid < postedThrough) {
    throw new Error(`EMIs up to #${postedThrough} are already in your transactions`)
  }

  const accountId = input.accountId ?? existing.account_id
  const paymentAccountId = input.kind === "loan" ? toDbAccountId(input.paymentAccountId) : null
  if (paymentAccountId && paymentAccountId === accountId) {
    throw new Error("Pay the EMI from a different account than the loan itself")
  }

  const status =
    installmentsPaid >= input.tenureMonths ? "closed" : existing.status === "closed" ? "active" : existing.status
  const { error } = await supabase
    .from("emis")
    .update({
      name,
      account_id: accountId,
      payment_account_id: paymentAccountId,
      principal: input.principal,
      annual_rate: input.annualRate,
      tenure_months: input.tenureMonths,
      emi_amount: input.emiAmount,
      first_due_date: input.firstDueDate,
      installments_paid: installmentsPaid,
      outstanding_principal: outstanding,
      category: input.category,
      status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
  if (error) throw error

  const delta = outstanding - Number(existing.outstanding_principal)
  if (input.kind === "loan" && accountId === existing.account_id && Math.abs(delta) >= 0.01) {
    const { data: account, error: accountError } = await supabase
      .from("accounts")
      .select("balance")
      .eq("id", accountId)
      .single()
    if (accountError) throw accountError
    const { error: balanceError } = await supabase
      .from("accounts")
      .update({
        balance: Math.max(Number(account.balance) + delta, 0),
        last_updated: new Date().toISOString().slice(0, 10),
      })
      .eq("id", accountId)
    if (balanceError) throw balanceError
  }

  if (input.recordPaidInstallments && installmentsPaid > 0) {
    await recordPaidInstallments(supabase, id)
  }

  revalidateEmis()
}

export async function setEmiStatus(id: string, status: Exclude<EmiStatus, "closed"> | "closed") {
  const supabase = await authenticatedClient()
  const { error } = await supabase
    .from("emis")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id)
  if (error) throw error
  revalidateEmis()
}

/** Removes the EMI plan. Posted transactions and the loan account are kept. */
export async function deleteEmi(id: string) {
  const supabase = await authenticatedClient()
  const { error } = await supabase.from("emis").delete().eq("id", id)
  if (error) throw error
  revalidateEmis()
}

export async function materializeEmis(today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error("Invalid local date")
  const supabase = await authenticatedClient()
  const { data, error } = await supabase.rpc("materialize_due_emis", { p_today: today })
  if (error) throw error
  const count = Number(data)
  if (count > 0) revalidateEmis()
  return count
}
