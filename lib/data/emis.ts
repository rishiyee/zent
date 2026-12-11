import { createClient } from "@/lib/supabase/server"
import { Emi, EmiKind, EmiPayment, EmiStatus } from "@/lib/emis"

type EmiRow = {
  id: string
  name: string
  kind: EmiKind
  account_id: string
  payment_account_id: string | null
  principal: number
  annual_rate: number
  tenure_months: number
  emi_amount: number
  first_due_date: string
  installments_paid: number
  outstanding_principal: number
  category: string | null
  status: EmiStatus
}

type EmiPaymentRow = {
  id: string
  emi_id: string
  installment_no: number
  due_date: string
  amount: number
  principal_part: number
  interest_part: number
  transaction_id: string | null
}

export async function getEmis(): Promise<Emi[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("emis")
    .select("*")
    .order("created_at", { ascending: true })
  if (error) throw error
  return (data as EmiRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    kind: row.kind,
    accountId: row.account_id,
    paymentAccountId: row.payment_account_id,
    principal: Number(row.principal),
    annualRate: Number(row.annual_rate),
    tenureMonths: row.tenure_months,
    emiAmount: Number(row.emi_amount),
    firstDueDate: row.first_due_date,
    installmentsPaid: row.installments_paid,
    outstandingPrincipal: Number(row.outstanding_principal),
    category: row.category,
    status: row.status,
  }))
}

export async function getEmiPayments(): Promise<EmiPayment[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("emi_payments")
    .select("*")
    .order("installment_no", { ascending: true })
  if (error) throw error
  return (data as EmiPaymentRow[]).map((row) => ({
    id: row.id,
    emiId: row.emi_id,
    installmentNo: row.installment_no,
    dueDate: row.due_date,
    amount: Number(row.amount),
    principalPart: Number(row.principal_part),
    interestPart: Number(row.interest_part),
    transactionId: row.transaction_id,
  }))
}
