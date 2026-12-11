"use client"

import * as React from "react"
import { CheckCircle2, CircleDot } from "lucide-react"

import { amortizationSchedule, Emi, EmiPayment, emiDueDate, emiKindLabels } from "@/lib/emis"
import { cn } from "@/lib/utils"
import { useCurrency } from "@/components/currency-provider"
import { Badge } from "@/components/ui/badge"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"

const dateFormatter = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" })
const shortDateFormatter = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" })
const toDate = (date: string) => new Date(`${date}T12:00:00`)

type Row = ReturnType<typeof amortizationSchedule>[number] & {
  state: "paid" | "next" | "upcoming"
  posted: boolean
}

export function EmiScheduleSheet({
  emi,
  payments,
  onOpenChange,
}: {
  emi: Emi | null
  payments: EmiPayment[]
  onOpenChange: (open: boolean) => void
}) {
  // Keep showing the last EMI while the sheet animates closed.
  const [shown, setShown] = React.useState(emi)
  if (emi && emi !== shown) setShown(emi)

  return (
    <Sheet open={!!emi} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        {shown && <ScheduleBody emi={shown} payments={payments} />}
      </SheetContent>
    </Sheet>
  )
}

function ScheduleBody({ emi, payments }: { emi: Emi; payments: EmiPayment[] }) {
  const { format } = useCurrency()
  const scrollRef = React.useRef<HTMLDivElement>(null)

  const rows = React.useMemo<Row[]>(() => {
    const posted = new Map(payments.filter((p) => p.emiId === emi.id).map((p) => [p.installmentNo, p]))
    const running = emi.status !== "closed"
    return amortizationSchedule(emi).map((row) => {
      const payment = posted.get(row.installmentNo)
      const base = payment
        ? { ...row, amount: payment.amount, principalPart: payment.principalPart, interestPart: payment.interestPart }
        : row
      const state: Row["state"] =
        row.installmentNo <= emi.installmentsPaid
          ? "paid"
          : running && row.installmentNo === emi.installmentsPaid + 1
            ? "next"
            : "upcoming"
      return { ...base, state, posted: !!payment }
    })
  }, [emi, payments])

  const years = React.useMemo(() => {
    const groups = new Map<string, Row[]>()
    for (const row of rows) {
      const year = row.dueDate.slice(0, 4)
      groups.set(year, [...(groups.get(year) ?? []), row])
    }
    return [...groups.entries()]
  }, [rows])

  const totalInterest = rows.reduce((sum, row) => sum + row.interestPart, 0)
  const progress = Math.round((emi.installmentsPaid / emi.tenureMonths) * 100)
  const endsOn = emiDueDate(emi.firstDueDate, emi.tenureMonths)
  const multiYear = years.length > 1

  // Open scrolled to the next installment so long loans don't start at row 1.
  React.useEffect(() => {
    const container = scrollRef.current
    const target = container?.querySelector<HTMLElement>("[data-state=next]")
    if (!container || !target) return
    container.scrollTop = Math.max(target.offsetTop - container.clientHeight / 3, 0)
  }, [emi.id])

  return (
    <>
      <SheetHeader className="gap-1 border-b pr-12">
        <div className="flex flex-wrap items-center gap-2">
          <SheetTitle className="truncate text-lg font-semibold">{emi.name}</SheetTitle>
          <Badge variant="outline">{emiKindLabels[emi.kind]}</Badge>
          {emi.status !== "active" && (
            <Badge variant="secondary">{emi.status === "paused" ? "Paused" : "Closed"}</Badge>
          )}
        </div>
        <SheetDescription>
          Repayment schedule · {emi.annualRate ? `${emi.annualRate}% interest a year` : "No-cost EMI"}
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-4 border-b p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="EMI / month" value={format(emi.emiAmount)} />
          <Stat label="Still owed" value={format(emi.outstandingPrincipal)} />
          <Stat label="Total interest" value={format(totalInterest)} />
          <Stat label="Ends" value={dateFormatter.format(toDate(endsOn))} />
        </div>
        <div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              <span className="font-medium text-foreground">{emi.installmentsPaid}</span> of {emi.tenureMonths} paid
            </span>
            <span>{progress}%</span>
          </div>
          <div
            className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Repayment progress"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
          </div>
        </div>
      </div>

      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-20 bg-popover text-xs text-muted-foreground shadow-[inset_0_-1px_0] shadow-border">
            <tr>
              <th className="w-10 py-2 pl-4 text-left font-medium">#</th>
              <th className="py-2 pr-2 text-left font-medium">Due date</th>
              <th className="py-2 pr-2 text-right font-medium">EMI</th>
              <th className="hidden py-2 pr-2 text-right font-medium sm:table-cell">Principal</th>
              <th className="hidden py-2 pr-2 text-right font-medium sm:table-cell">Interest</th>
              <th className="py-2 pr-4 text-right font-medium">Owed after</th>
            </tr>
          </thead>
          {years.map(([year, yearRows]) => (
            <tbody key={year}>
              {multiYear && (
                <tr className="bg-muted/60 text-xs">
                  <td colSpan={3} className="py-1.5 pl-4 font-semibold">{year}</td>
                  <td className="hidden py-1.5 pr-2 text-right tabular-nums text-muted-foreground sm:table-cell">
                    {format(yearRows.reduce((sum, row) => sum + row.principalPart, 0))}
                  </td>
                  <td className="hidden py-1.5 pr-2 text-right tabular-nums text-muted-foreground sm:table-cell">
                    {format(yearRows.reduce((sum, row) => sum + row.interestPart, 0))}
                  </td>
                  <td className="py-1.5 pr-4 text-right text-muted-foreground">
                    {yearRows.length} EMI{yearRows.length === 1 ? "" : "s"}
                  </td>
                </tr>
              )}
              {yearRows.map((row) => (
                <tr
                  key={row.installmentNo}
                  data-state={row.state}
                  className={cn(
                    "border-b last:border-b-0",
                    row.state === "paid" && "text-muted-foreground",
                    row.state === "next" && "bg-primary/5"
                  )}
                >
                  <td className="py-2.5 pl-4 align-top tabular-nums">{row.installmentNo}</td>
                  <td className="py-2.5 pr-2 align-top">
                    <div className="flex items-center gap-1.5">
                      {row.state === "paid" ? (
                        <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-hidden />
                      ) : row.state === "next" ? (
                        <CircleDot className="size-3.5 shrink-0 text-primary" aria-hidden />
                      ) : (
                        <span className="size-3.5 shrink-0" aria-hidden />
                      )}
                      <span className={cn("whitespace-nowrap", row.state === "next" && "font-medium text-foreground")}>
                        {multiYear ? shortDateFormatter.format(toDate(row.dueDate)) : dateFormatter.format(toDate(row.dueDate))}
                      </span>
                    </div>
                    <div className="mt-0.5 pl-5 text-xs">
                      {row.state === "paid" ? (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {row.posted ? "Paid · in transactions" : "Paid"}
                        </span>
                      ) : row.state === "next" ? (
                        <span className="text-primary">Next</span>
                      ) : null}
                    </div>
                  </td>
                  <td className={cn("py-2.5 pr-2 text-right align-top tabular-nums", row.state !== "paid" && "font-medium text-foreground")}>
                    {format(row.amount)}
                    <div className="mt-0.5 text-xs font-normal text-muted-foreground sm:hidden">
                      {format(row.principalPart)} + {format(row.interestPart)}
                    </div>
                  </td>
                  <td className="hidden py-2.5 pr-2 text-right align-top tabular-nums sm:table-cell">{format(row.principalPart)}</td>
                  <td className="hidden py-2.5 pr-2 text-right align-top tabular-nums sm:table-cell">{format(row.interestPart)}</td>
                  <td className="py-2.5 pr-4 text-right align-top tabular-nums">{format(row.balanceAfter)}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
        <p className="px-4 py-4 text-xs text-muted-foreground">
          Interest is charged monthly on the principal still owed, so early EMIs are mostly interest and later ones
          mostly principal.
        </p>
      </div>
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/50 px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate font-semibold tabular-nums">{value}</p>
    </div>
  )
}
