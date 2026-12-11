"use client"

import * as React from "react"
import { format as formatDateFns } from "date-fns"
import { CalendarIcon, CreditCard, Landmark, Plus } from "lucide-react"

import { EmiInput } from "@/app/(dashboard)/emis/actions"
import { Account } from "@/lib/accounts"
import { CategoryGroup } from "@/lib/categories"
import {
  amortizationSchedule,
  calculateEmi,
  Emi,
  EmiKind,
  emiDueDate,
  installmentsDueBy,
  localDateString,
  solveAnnualRate,
} from "@/lib/emis"
import { transactionAccountOptions } from "@/lib/transactions"
import { cn } from "@/lib/utils"
import { useCurrency } from "@/components/currency-provider"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CategorySelect } from "@/components/transactions/category-select"

const NEW_LOAN_ACCOUNT = "__new__"
const DEFAULT_CATEGORY = "__default__"

type FormValue = {
  kind: EmiKind
  name: string
  accountId: string
  paymentAccountId: string
  principal: string
  annualRate: string
  tenureMonths: string
  emiOverride: string
  /** True when the interest rate is worked out from the EMI the user typed. */
  rateFromEmi: boolean
  firstDueDate: string
  installmentsPaid: string
  installmentsPaidTouched: boolean
  recordPaid: boolean
  category: string
}

function emptyForm(payFrom: string): FormValue {
  return {
    kind: "loan",
    name: "",
    accountId: NEW_LOAN_ACCOUNT,
    paymentAccountId: payFrom,
    principal: "",
    annualRate: "",
    tenureMonths: "",
    emiOverride: "",
    rateFromEmi: false,
    firstDueDate: "",
    installmentsPaid: "0",
    installmentsPaidTouched: false,
    recordPaid: true,
    category: DEFAULT_CATEGORY,
  }
}

function formFromEmi(emi: Emi): FormValue {
  // Keep the lender's exact EMI if it differs from what the rate alone gives.
  const matchesRate = Math.abs(calculateEmi(emi.principal, emi.annualRate, emi.tenureMonths) - emi.emiAmount) < 0.01
  return {
    kind: emi.kind,
    name: emi.name,
    accountId: emi.accountId,
    paymentAccountId: emi.paymentAccountId ?? "CASH",
    principal: String(emi.principal),
    annualRate: String(emi.annualRate),
    tenureMonths: String(emi.tenureMonths),
    emiOverride: matchesRate ? "" : String(emi.emiAmount),
    rateFromEmi: !matchesRate,
    firstDueDate: emi.firstDueDate,
    installmentsPaid: String(emi.installmentsPaid),
    installmentsPaidTouched: true,
    recordPaid: true,
    category: emi.category ?? DEFAULT_CATEGORY,
  }
}

type EmiFormDrawerProps = {
  accounts: Account[]
  categoryGroups: CategoryGroup[]
  onSubmit: (input: EmiInput) => Promise<boolean>
} & (
  | { mode: "add"; triggerLabel?: string }
  | {
      mode: "edit"
      emi: Emi
      open: boolean
      onOpenChange: (open: boolean) => void
      /** Installments of this EMI already in transactions (and the highest installment number among them). */
      postedCount: number
      postedThrough: number
    }
)

export function EmiFormDrawer(props: EmiFormDrawerProps) {
  const { accounts, categoryGroups, onSubmit } = props
  const editing = props.mode === "edit"
  const postedCount = editing ? props.postedCount : 0
  const postedThrough = editing ? props.postedThrough : 0
  const { format } = useCurrency()
  const loanAccounts = accounts.filter((a) => a.category === "loan")
  const cardAccounts = accounts.filter((a) => a.category === "credit-card")
  const payFromOptions = transactionAccountOptions(
    accounts.filter((a) => a.category !== "loan").map((a) => ({ id: a.id, name: a.name }))
  )
  const defaultPayFrom =
    accounts.find((a) => a.category === "checking" || a.category === "savings")?.id ?? "CASH"

  const [addOpen, setAddOpen] = React.useState(false)
  const open = editing ? props.open : addOpen
  const [saving, setSaving] = React.useState(false)
  const [dateOpen, setDateOpen] = React.useState(false)
  const [form, setForm] = React.useState(() =>
    props.mode === "edit" ? formFromEmi(props.emi) : emptyForm(defaultPayFrom)
  )

  const firstDueDate = form.firstDueDate ? new Date(`${form.firstDueDate}T12:00:00`) : undefined
  const principal = Number.parseFloat(form.principal)
  const annualRate = form.annualRate.trim() ? Number.parseFloat(form.annualRate) : 0
  const tenureMonths = Number.parseInt(form.tenureMonths, 10)
  const validTerms =
    principal > 0 && annualRate >= 0 && annualRate < 100 && tenureMonths >= 1 && tenureMonths <= 600
  const computedEmi = validTerms ? calculateEmi(principal, annualRate, tenureMonths) : 0
  const emiOverride = Number.parseFloat(form.emiOverride)
  const emiAmount = form.emiOverride.trim() && emiOverride > 0 ? emiOverride : computedEmi
  // The EMI the user typed can't pay off the loan (or implies 100%+ interest).
  const emiInvalid =
    form.rateFromEmi && emiOverride > 0 && principal > 0 && tenureMonths > 0 &&
    solveAnnualRate(principal, tenureMonths, emiOverride) === null
  const installmentsPaid = Math.min(
    Math.max(Number.parseInt(form.installmentsPaid, 10) || 0, 0),
    validTerms ? tenureMonths : 0
  )

  const schedule = React.useMemo(
    () =>
      validTerms && emiAmount > 0 && form.firstDueDate
        ? amortizationSchedule({ principal, annualRate, tenureMonths, emiAmount, firstDueDate: form.firstDueDate })
        : [],
    [validTerms, principal, annualRate, tenureMonths, emiAmount, form.firstDueDate]
  )
  const totalInterest = schedule.reduce((sum, row) => sum + row.interestPart, 0)
  const outstandingNow = installmentsPaid ? (schedule[installmentsPaid - 1]?.balanceAfter ?? 0) : principal
  const today = localDateString()
  const dueThroughToday =
    schedule.length && form.firstDueDate ? installmentsDueBy(form.firstDueDate, tenureMonths, today) : 0
  const willPostNow = Math.max(dueThroughToday - installmentsPaid, 0)
  // Installments already in transactions can't be "un-paid" here.
  const paidBelowPosted = editing && validTerms && installmentsPaid < postedThrough
  const unrecordedPaid = Math.max(installmentsPaid - postedCount, 0)
  const nextDue =
    schedule.length && installmentsPaid < tenureMonths ? emiDueDate(form.firstDueDate, installmentsPaid + 1) : null

  const canSubmit =
    form.name.trim().length > 0 &&
    validTerms &&
    emiAmount > 0 &&
    !emiInvalid &&
    !paidBelowPosted &&
    !!form.firstDueDate &&
    (form.kind === "loan" || !!form.accountId) &&
    !saving

  function update(patch: Partial<FormValue>) {
    setForm((current) => {
      const next = { ...current, ...patch }
      // Typing the EMI works out the interest rate; typing the rate works out the EMI.
      if (patch.annualRate !== undefined) {
        next.rateFromEmi = false
        next.emiOverride = ""
      } else if (patch.emiOverride !== undefined) {
        next.rateFromEmi = patch.emiOverride.trim() !== ""
        if (!next.rateFromEmi && current.rateFromEmi) next.annualRate = ""
      }
      if (next.rateFromEmi) {
        const rate = solveAnnualRate(
          Number.parseFloat(next.principal),
          Number.parseInt(next.tenureMonths, 10),
          Number.parseFloat(next.emiOverride)
        )
        next.annualRate = rate === null ? "" : String(rate)
      }
      // Until the user edits it, assume every installment due before today is already paid.
      if (!next.installmentsPaidTouched && (patch.firstDueDate !== undefined || patch.tenureMonths !== undefined)) {
        const tenure = Number.parseInt(next.tenureMonths, 10)
        if (next.firstDueDate && tenure > 0) {
          const yesterday = new Date()
          yesterday.setDate(yesterday.getDate() - 1)
          next.installmentsPaid = String(installmentsDueBy(next.firstDueDate, tenure, localDateString(yesterday)))
        }
      }
      return next
    })
  }

  function setKind(kind: EmiKind) {
    update({ kind, accountId: kind === "loan" ? NEW_LOAN_ACCOUNT : (cardAccounts[0]?.id ?? "") })
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!canSubmit) return
    setSaving(true)
    const ok = await onSubmit({
      name: form.name.trim(),
      kind: form.kind,
      accountId: form.accountId === NEW_LOAN_ACCOUNT ? null : form.accountId,
      paymentAccountId: form.paymentAccountId,
      principal,
      annualRate,
      tenureMonths,
      emiAmount,
      firstDueDate: form.firstDueDate,
      installmentsPaid,
      recordPaidInstallments: form.recordPaid,
      category: form.category === DEFAULT_CATEGORY ? null : form.category,
    })
    setSaving(false)
    if (!ok) return
    if (props.mode === "edit") {
      props.onOpenChange(false)
    } else {
      setForm(emptyForm(defaultPayFrom))
      setAddOpen(false)
    }
  }

  const loanAccountItems = {
    ...(editing ? {} : { [NEW_LOAN_ACCOUNT]: "Create a new loan account" }),
    ...Object.fromEntries(loanAccounts.map((a) => [a.id, a.name])),
  }

  return (
    <Drawer
      open={open}
      swipeDirection="right"
      onOpenChange={(next) => {
        if (props.mode === "edit") {
          props.onOpenChange(next)
          return
        }
        setAddOpen(next)
        if (!next) setForm(emptyForm(defaultPayFrom))
      }}
    >
      {props.mode === "add" && (
        <DrawerTrigger render={<Button size="sm" />}>
          <Plus />
          {props.triggerLabel ?? "Add EMI"}
        </DrawerTrigger>
      )}
      <DrawerContent className="max-h-[calc(100dvh-1rem)]">
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DrawerHeader className="border-b">
            <DrawerTitle>{editing ? "Edit EMI" : "Add EMI"}</DrawerTitle>
            <DrawerDescription>
              {editing
                ? "Changing the terms recalculates what you still owe. Installments already in your transactions stay as they are."
                : "Each installment is added to your transactions on its due date, ready for you to review."}
            </DrawerDescription>
          </DrawerHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4 pb-8">
            <div className="grid grid-cols-2 gap-1 rounded-lg border p-1" role="radiogroup" aria-label="EMI type">
              {([
                { kind: "loan", label: "Loan", icon: Landmark },
                { kind: "card", label: "Credit card EMI", icon: CreditCard },
              ] as const).map((option) => (
                <Button
                  key={option.kind}
                  type="button"
                  role="radio"
                  aria-checked={form.kind === option.kind}
                  variant={form.kind === option.kind ? "secondary" : "ghost"}
                  size="sm"
                  disabled={editing && form.kind !== option.kind}
                  onClick={() => setKind(option.kind)}
                >
                  <option.icon />
                  {option.label}
                </Button>
              ))}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="emi-name">Name</Label>
              <Input
                id="emi-name"
                placeholder={form.kind === "loan" ? "e.g. Home loan – HDFC" : "e.g. iPhone 16 EMI"}
                value={form.name}
                onChange={(e) => update({ name: e.target.value })}
                required
                autoFocus={!editing}
              />
            </div>

            {form.kind === "loan" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <Label>Loan account</Label>
                  <Select
                    items={loanAccountItems}
                    value={form.accountId}
                    onValueChange={(next: string | null) => next && update({ accountId: next })}
                  >
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(loanAccountItems).map(([id, label]) => (
                        <SelectItem key={id} value={id}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-2">
                  <Label>Pay EMI from</Label>
                  <Select
                    items={Object.fromEntries(payFromOptions.map((a) => [a.id, a.name]))}
                    value={form.paymentAccountId}
                    onValueChange={(next: string | null) => next && update({ paymentAccountId: next })}
                  >
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {payFromOptions.map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <Label>Credit card</Label>
                {cardAccounts.length ? (
                  <Select
                    items={Object.fromEntries(cardAccounts.map((a) => [a.id, a.name]))}
                    value={form.accountId}
                    onValueChange={(next: string | null) => next && update({ accountId: next })}
                  >
                    <SelectTrigger className="w-full"><SelectValue placeholder="Choose a card" /></SelectTrigger>
                    <SelectContent>
                      {cardAccounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <p className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
                    Add a credit card first, then convert purchases on it to EMIs here.
                  </p>
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="emi-principal">{form.kind === "loan" ? "Loan amount" : "Purchase amount"}</Label>
                <Input id="emi-principal" type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00"
                  value={form.principal} onChange={(e) => update({ principal: e.target.value })} required />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="emi-rate">Interest % per year</Label>
                <Input id="emi-rate" type="number" inputMode="decimal" min="0" max="99" step="0.01" placeholder="0 = no-cost"
                  value={form.annualRate} onChange={(e) => update({ annualRate: e.target.value })} />
                {form.rateFromEmi && form.annualRate !== "" && (
                  <p className="text-xs text-muted-foreground">
                    {Number(form.annualRate) === 0 ? "No-cost EMI, based on your EMI." : "Worked out from your EMI."}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="emi-tenure">Tenure (months)</Label>
                <Input id="emi-tenure" type="number" inputMode="numeric" min="1" max="600" step="1" placeholder="e.g. 12"
                  value={form.tenureMonths} onChange={(e) => update({ tenureMonths: e.target.value })} required />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="emi-amount">EMI per month</Label>
                <Input id="emi-amount" type="number" inputMode="decimal" min="0" step="0.01"
                  placeholder={computedEmi ? computedEmi.toFixed(2) : "Calculated"}
                  value={form.emiOverride} onChange={(e) => update({ emiOverride: e.target.value })} />
                {emiInvalid ? (
                  <p className="text-xs text-destructive">
                    {emiOverride * tenureMonths < principal
                      ? `Too low: ${tenureMonths} EMIs of this amount don't cover the ${form.kind === "loan" ? "loan" : "purchase"} amount.`
                      : "Too high: that works out to 100% interest or more."}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Enter your lender&apos;s EMI and we&apos;ll work out the interest.
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="emi-first-date">First EMI date</Label>
                <Popover open={dateOpen} onOpenChange={setDateOpen}>
                  <PopoverTrigger
                    render={
                      <Button
                        id="emi-first-date"
                        type="button"
                        variant="outline"
                        className={cn("w-full justify-start font-normal", !firstDueDate && "text-muted-foreground")}
                      />
                    }
                  >
                    <CalendarIcon />
                    <span className="truncate">{firstDueDate ? formatDateFns(firstDueDate, "d MMM yyyy") : "Pick a date"}</span>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      captionLayout="dropdown"
                      startMonth={new Date(new Date().getFullYear() - 30, 0)}
                      endMonth={new Date(new Date().getFullYear() + 5, 11)}
                      selected={firstDueDate}
                      defaultMonth={firstDueDate ?? new Date()}
                      onSelect={(date) => {
                        if (!date) return
                        update({ firstDueDate: localDateString(date) })
                        setDateOpen(false)
                      }}
                      autoFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="emi-paid">EMIs already paid</Label>
                <Input id="emi-paid" type="number" inputMode="numeric" min="0" step="1"
                  max={validTerms ? tenureMonths : undefined}
                  value={form.installmentsPaid}
                  onChange={(e) => update({ installmentsPaid: e.target.value, installmentsPaidTouched: true })} />
                {paidBelowPosted ? (
                  <p className="text-xs text-destructive">
                    At least {postedThrough}: EMIs up to #{postedThrough} are already in your transactions.
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {editing ? "Including ones paid outside the app." : "Paid before adding it here."}
                  </p>
                )}
              </div>
            </div>

            {validTerms && unrecordedPaid > 0 && (
              <div className="flex items-start gap-2 rounded-lg border p-3">
                <Checkbox
                  id="emi-record-paid"
                  checked={form.recordPaid}
                  onCheckedChange={(checked) => update({ recordPaid: Boolean(checked) })}
                  className="mt-0.5"
                />
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor="emi-record-paid" className="font-normal">
                    Add the {unrecordedPaid} paid EMI{unrecordedPaid === 1 ? "" : "s"}
                    {editing ? " not yet in" : " to"} transactions
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Recorded as history on their due dates; account balances aren&apos;t changed. Turn off if
                    they&apos;re already in your transactions from a statement import.
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label>Category for installments</Label>
              <CategorySelect
                groups={categoryGroups.filter((group) => group.type === "expense")}
                value={form.category}
                onValueChange={(next) => update({ category: next })}
                leadingOptions={[{ value: DEFAULT_CATEGORY, label: "EMI" }]}
                className="w-full"
              />
            </div>

            {schedule.length > 0 && (
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-4 text-sm sm:grid-cols-4">
                <div><p className="text-xs text-muted-foreground">EMI / month</p><p className="mt-1 font-semibold tabular-nums">{format(emiAmount)}</p></div>
                <div><p className="text-xs text-muted-foreground">Total interest</p><p className="mt-1 font-semibold tabular-nums">{format(totalInterest)}</p></div>
                <div><p className="text-xs text-muted-foreground">Total payable</p><p className="mt-1 font-semibold tabular-nums">{format(principal + totalInterest)}</p></div>
                <div><p className="text-xs text-muted-foreground">Still owed</p><p className="mt-1 font-semibold tabular-nums">{format(outstandingNow)}</p></div>
                <p className={cn("col-span-full text-xs", willPostNow ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
                  {willPostNow
                    ? `${willPostNow} installment${willPostNow === 1 ? " is" : "s are"} due up to today and will be added as pending transactions.`
                    : nextDue
                      ? `Next EMI on ${new Date(`${nextDue}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}.`
                      : "All installments are already paid; this EMI will be saved as completed."}
                </p>
              </div>
            )}
          </div>
          <DrawerFooter className="border-t bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button type="submit" disabled={!canSubmit}>{saving ? "Saving…" : editing ? "Save changes" : "Save EMI"}</Button>
            <DrawerClose render={<Button variant="outline" type="button" />}>Cancel</DrawerClose>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  )
}
