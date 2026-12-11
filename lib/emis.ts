export type EmiKind = "loan" | "card"
export type EmiStatus = "active" | "paused" | "closed"

export type Emi = {
  id: string
  name: string
  kind: EmiKind
  /** Loan account (kind "loan") or credit card account (kind "card"). */
  accountId: string
  /** Account each loan installment is paid from; null = cash. Unused for card EMIs. */
  paymentAccountId: string | null
  principal: number
  annualRate: number
  tenureMonths: number
  emiAmount: number
  firstDueDate: string
  installmentsPaid: number
  outstandingPrincipal: number
  category: string | null
  status: EmiStatus
}

export type EmiPayment = {
  id: string
  emiId: string
  installmentNo: number
  dueDate: string
  amount: number
  principalPart: number
  interestPart: number
  transactionId: string | null
}

export type EmiScheduleRow = {
  installmentNo: number
  dueDate: string
  amount: number
  principalPart: number
  interestPart: number
  /** Principal still owed after this installment. */
  balanceAfter: number
}

export const emiKindLabels: Record<EmiKind, string> = {
  loan: "Loan",
  card: "Card EMI",
}

const round2 = (value: number) => Math.round(value * 100) / 100

/** Standard reducing-balance EMI: P·r·(1+r)^n / ((1+r)^n − 1), r = monthly rate. */
export function calculateEmi(principal: number, annualRate: number, tenureMonths: number) {
  if (principal <= 0 || tenureMonths <= 0) return 0
  const r = annualRate / 1200
  if (r === 0) return round2(principal / tenureMonths)
  const factor = Math.pow(1 + r, tenureMonths)
  return round2((principal * r * factor) / (factor - 1))
}

/**
 * Annual interest rate (%) implied by an EMI, found by bisection on the monthly rate.
 * Returns 0 for a no-cost EMI (EMI × tenure ≈ principal) and null when the EMI can't
 * repay the principal (EMI × tenure < principal) or the rate would be 100%+ a year.
 */
export function solveAnnualRate(principal: number, tenureMonths: number, emi: number) {
  if (principal <= 0 || tenureMonths <= 0 || emi <= 0) return null
  const totalPaid = emi * tenureMonths
  if (totalPaid < principal - 0.01 * tenureMonths) return null
  if (totalPaid <= principal + 0.01 * tenureMonths) return 0

  const emiAt = (r: number) => {
    const factor = Math.pow(1 + r, tenureMonths)
    return (principal * r * factor) / (factor - 1)
  }
  let low = 0
  let high = 100 / 1200
  if (emiAt(high) < emi) return null
  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2
    if (emiAt(mid) < emi) low = mid
    else high = mid
  }
  return Math.round(((low + high) / 2) * 1200 * 100) / 100
}

/** Adds months the way Postgres does: the day clamps to the end of shorter months. */
export function addMonths(date: string, months: number) {
  const [year, month, day] = date.split("-").map(Number)
  const target = new Date(Date.UTC(year, month - 1 + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, lastDay))
  return target.toISOString().slice(0, 10)
}

export function emiDueDate(firstDueDate: string, installmentNo: number) {
  return addMonths(firstDueDate, installmentNo - 1)
}

/** Full repayment schedule; mirrors materialize_due_emis() in the database. */
export function amortizationSchedule({
  principal,
  annualRate,
  tenureMonths,
  emiAmount,
  firstDueDate,
}: Pick<Emi, "principal" | "annualRate" | "tenureMonths" | "emiAmount" | "firstDueDate">): EmiScheduleRow[] {
  const rows: EmiScheduleRow[] = []
  let outstanding = round2(principal)
  for (let n = 1; n <= tenureMonths; n++) {
    const interest = round2((outstanding * annualRate) / 1200)
    const principalPart =
      n === tenureMonths || emiAmount - interest >= outstanding
        ? outstanding
        : Math.max(round2(emiAmount - interest), 0)
    outstanding = round2(outstanding - principalPart)
    rows.push({
      installmentNo: n,
      dueDate: emiDueDate(firstDueDate, n),
      amount: round2(principalPart + interest),
      principalPart,
      interestPart: interest,
      balanceAfter: outstanding,
    })
  }
  return rows
}

/** Number of installments with a due date on or before `today` (yyyy-mm-dd). */
export function installmentsDueBy(firstDueDate: string, tenureMonths: number, today: string) {
  let count = 0
  while (count < tenureMonths && emiDueDate(firstDueDate, count + 1) <= today) count++
  return count
}

export function nextEmiDueDate(emi: Pick<Emi, "firstDueDate" | "installmentsPaid" | "tenureMonths" | "status">) {
  if (emi.status === "closed" || emi.installmentsPaid >= emi.tenureMonths) return null
  return emiDueDate(emi.firstDueDate, emi.installmentsPaid + 1)
}

export function localDateString(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}
