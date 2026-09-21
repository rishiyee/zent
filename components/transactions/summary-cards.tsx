"use client"

import * as React from "react"
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react"

import { Account, netWorthSummary } from "@/lib/accounts"
import { Transaction } from "@/lib/transactions"
import { useCurrency } from "@/components/currency-provider"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

function AnimatedValue({
  value,
  format,
}: {
  value: number
  format: (value: number) => string
}) {
  const [displayedValue, setDisplayedValue] = React.useState(value)
  const displayedValueRef = React.useRef(value)
  const isFirstRender = React.useRef(true)

  React.useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      displayedValueRef.current = value
      const frame = window.requestAnimationFrame(() => setDisplayedValue(value))
      return () => window.cancelAnimationFrame(frame)
    }

    const startValue = displayedValueRef.current
    const startTime = performance.now()
    const duration = 450
    let frame = 0

    const tick = (time: number) => {
      const progress = Math.min((time - startTime) / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      const nextValue = startValue + (value - startValue) * eased
      displayedValueRef.current = nextValue
      setDisplayedValue(nextValue)

      if (progress < 1) frame = window.requestAnimationFrame(tick)
    }

    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [value])

  return <span aria-live="polite">{format(displayedValue)}</span>
}

function monthKey(dateStr: string) {
  return dateStr.slice(0, 7)
}

function sumByType(transactions: Transaction[], type: "income" | "expense") {
  return transactions
    .filter((t) => t.type === type && !t.linkedPaymentId && !t.transferToAccountId)
    .reduce((sum, t) => sum + t.amount, 0)
}

function trendMeta(
  current: number,
  previous: number
): { trend: string; up: boolean | null; footerTitle: string } {
  if (previous === 0) {
    if (current === 0) {
      return { trend: "No data", up: null, footerTitle: "No activity last month" }
    }
    return { trend: "New", up: null, footerTitle: "No prior month to compare" }
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100
  const rounded = Math.abs(pct) < 0.05 ? 0 : pct
  const up = rounded > 0 ? true : rounded < 0 ? false : null
  const trend = `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}%`
  const footerTitle =
    up === true ? "Up from last month" : up === false ? "Down from last month" : "Flat vs last month"
  return { trend, up, footerTitle }
}

export function SummaryCards({
  transactions,
  accounts = [],
}: {
  transactions: Transaction[]
  accounts?: Account[]
}) {
  const { format } = useCurrency()
  const income = sumByType(transactions, "income")
  const expenses = sumByType(transactions, "expense")

  const now = new Date()
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  const previousMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const previousMonthKey = `${previousMonthDate.getFullYear()}-${String(previousMonthDate.getMonth() + 1).padStart(2, "0")}`
  const thisMonthTxns = transactions.filter((t) => monthKey(t.date) === currentMonthKey)
  const lastMonthTxns = transactions.filter((t) => monthKey(t.date) === previousMonthKey)
  const thisMonthIncome = sumByType(thisMonthTxns, "income")
  const lastMonthIncome = sumByType(lastMonthTxns, "income")
  const thisMonthExpenses = sumByType(thisMonthTxns, "expense")
  const lastMonthExpenses = sumByType(lastMonthTxns, "expense")
  const incomeMeta = trendMeta(thisMonthIncome, lastMonthIncome)
  const expensesMeta = trendMeta(thisMonthExpenses, lastMonthExpenses)
  const cashFlowMeta = trendMeta(
    thisMonthIncome - thisMonthExpenses,
    lastMonthIncome - lastMonthExpenses
  )

  // Cash balance only counts transactions against asset accounts (checking,
  // savings, investment, untracked cash) — a credit card purchase doesn't move
  // cash until the bill is paid, so it's excluded here even though it counts as
  // spending above. The later "Credit card payment" transaction (an asset-account
  // expense) is what actually reduces cash, so it's included here even though the
  // Expenses total above skips it to avoid double-counting the original purchase.
  const accountSummary = netWorthSummary(accounts)
  const hasAccountBalances = accounts.length > 0
  const headlineValue = hasAccountBalances
    ? accountSummary.netWorth
    : income - expenses
  const needsReview = transactions.filter(
    (t) => t.status === "needs-review"
  ).length
  const pending = transactions.filter((t) => t.status === "pending").length

  const cards: {
    label: string
    value: number
    format: (value: number) => string
    trend?: string
    up: boolean | null
    footerTitle?: string
    footerSubtitle: string
  }[] = [
    {
      label: hasAccountBalances ? "Net Worth" : "Net Cash Flow",
      value: headlineValue,
      format,
      // Net worth is a point-in-time account balance snapshot — there's no
      // historical balance data to compare against, so no trend is shown.
      // Net cash flow (income − expenses) IS derived from transactions, so it
      // gets a real month-over-month trend like the cards below.
      trend: hasAccountBalances ? undefined : cashFlowMeta.trend,
      up: hasAccountBalances ? null : cashFlowMeta.up,
      footerTitle: hasAccountBalances ? undefined : cashFlowMeta.footerTitle,
      footerSubtitle: hasAccountBalances
        ? "Assets minus credit cards and other liabilities"
        : "Income minus expenses",
    },
    {
      label: "Income",
      value: income,
      format,
      trend: incomeMeta.trend,
      up: incomeMeta.up,
      footerTitle: incomeMeta.footerTitle,
      footerSubtitle: "Total income across all accounts",
    },
    {
      label: "Expenses",
      value: expenses,
      format,
      trend: expensesMeta.trend,
      up: expensesMeta.up,
      footerTitle: expensesMeta.footerTitle,
      footerSubtitle: "Total expenses across all accounts",
    },
    {
      label: "Needs Review",
      value: needsReview,
      format: (value: number) => String(Math.round(value)),
      trend: `${pending} pending`,
      up: null,
      footerTitle: "Awaiting categorization",
      footerSubtitle: "Uncategorized or unconfirmed transactions",
    },
  ]

  return (
    <div className="grid grid-cols-1 gap-4 *:data-[slot=card]:bg-linear-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card *:data-[slot=card]:shadow-xs sm:grid-cols-2 lg:grid-cols-4 dark:*:data-[slot=card]:bg-card">
      {cards.map((card) => (
        <Card key={card.label} className="@container/card">
          <CardHeader>
            <CardDescription>{card.label}</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
              <AnimatedValue value={card.value} format={card.format} />
            </CardTitle>
            {card.trend && (
              <CardAction>
                <Badge variant="outline">
                  {card.up === true && <TrendingUpIcon />}
                  {card.up === false && <TrendingDownIcon />}
                  {card.trend}
                </Badge>
              </CardAction>
            )}
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1.5 text-sm">
            {card.footerTitle && (
              <div className="line-clamp-1 flex gap-2 font-medium">
                {card.footerTitle}
                {card.up === true && <TrendingUpIcon className="size-4" />}
                {card.up === false && <TrendingDownIcon className="size-4" />}
              </div>
            )}
            <div className="text-muted-foreground">{card.footerSubtitle}</div>
          </CardFooter>
        </Card>
      ))}
    </div>
  )
}
