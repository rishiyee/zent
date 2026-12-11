"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { CalendarClock, CreditCard, Landmark, MoreHorizontal, Wallet } from "lucide-react"

import {
  addEmi,
  addPaidInstallmentsToTransactions,
  deleteEmi,
  EmiInput,
  materializeEmis,
  setEmiStatus,
  updateEmi,
} from "@/app/(dashboard)/emis/actions"
import { Account } from "@/lib/accounts"
import { CategoryGroup } from "@/lib/categories"
import { Emi, EmiPayment, emiDueDate, emiKindLabels, localDateString, nextEmiDueDate } from "@/lib/emis"
import { queryKeys } from "@/lib/query-keys"
import { cn } from "@/lib/utils"
import { useCurrency } from "@/components/currency-provider"
import { EmiFormDrawer } from "@/components/emis/emi-form-drawer"
import { EmiScheduleSheet } from "@/components/emis/emi-schedule-sheet"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { notify } from "@/components/ui/toast"

const dateFormatter = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" })
const formatDate = (date: string) => dateFormatter.format(new Date(`${date}T12:00:00`))

export function EmisView({
  emis,
  payments,
  accounts,
  categoryGroups,
}: {
  emis: Emi[]
  payments: EmiPayment[]
  accounts: Account[]
  categoryGroups: CategoryGroup[]
}) {
  const { format } = useCurrency()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [scheduleFor, setScheduleFor] = React.useState<Emi | null>(null)
  const [editing, setEditing] = React.useState<{ emi: Emi; session: number } | null>(null)
  const [editOpen, setEditOpen] = React.useState(false)
  const openEdit = (emi: Emi) => {
    setEditing((current) => ({ emi, session: (current?.session ?? 0) + 1 }))
    setEditOpen(true)
  }
  const [deleteTarget, setDeleteTarget] = React.useState<Emi | null>(null)
  const [pendingId, setPendingId] = React.useState<string | null>(null)

  const accountById = new Map(accounts.map((a) => [a.id, a]))
  const postedCount = new Map<string, number>()
  const postedThrough = new Map<string, number>()
  for (const payment of payments) {
    postedCount.set(payment.emiId, (postedCount.get(payment.emiId) ?? 0) + 1)
    postedThrough.set(payment.emiId, Math.max(postedThrough.get(payment.emiId) ?? 0, payment.installmentNo))
  }
  // Paid before tracking began, so not yet in transactions.
  const unrecorded = (emi: Emi) => Math.max(emi.installmentsPaid - (postedCount.get(emi.id) ?? 0), 0)
  const recordPaid = (emi: Emi) => {
    const count = unrecorded(emi)
    return () =>
      void run(emi.id, addPaidInstallmentsToTransactions(emi.id),
        `Added ${count} paid EMI${count === 1 ? "" : "s"} to transactions`)
  }
  const running = emis.filter((e) => e.status !== "closed")
  const completed = emis.filter((e) => e.status === "closed")
  const active = emis.filter((e) => e.status === "active")
  const monthlyOutflow = active.reduce((sum, e) => sum + e.emiAmount, 0)
  const totalOutstanding = running.reduce((sum, e) => sum + e.outstandingPrincipal, 0)
  const upcoming = active
    .map((e) => ({ emi: e, date: nextEmiDueDate(e) }))
    .filter((item): item is { emi: Emi; date: string } => !!item.date)
    .sort((a, b) => a.date.localeCompare(b.date))[0]

  async function run<T>(id: string | null, promise: Promise<T>, success: string, postDue = false) {
    setPendingId(id)
    const result = await notify(
      promise.then(async () => {
        if (postDue) await materializeEmis(localDateString())
        return true
      }),
      success
    )
    setPendingId(null)
    if (result) {
      queryClient.invalidateQueries({ queryKey: queryKeys.transactions })
      queryClient.invalidateQueries({ queryKey: queryKeys.accounts })
      queryClient.invalidateQueries({ queryKey: queryKeys.creditCards })
      router.refresh()
    }
    return !!result
  }

  const addDrawer = (label?: string) => (
    <EmiFormDrawer
      mode="add"
      accounts={accounts}
      categoryGroups={categoryGroups}
      triggerLabel={label}
      onSubmit={(input: EmiInput) => run(null, addEmi(input), "EMI added", true)}
    />
  )

  if (!emis.length) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-16 text-center">
        <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-muted">
          <Landmark className="size-5 text-muted-foreground" />
        </div>
        <h3 className="font-medium">No EMIs yet</h3>
        <p className="mt-1 mb-4 max-w-sm text-sm text-muted-foreground">
          Add a home, car or personal loan, or a credit card purchase you converted to EMI. Installments get logged
          automatically every month.
        </p>
        {addDrawer("Add your first EMI")}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Wallet className="size-4" />Monthly EMIs</div>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{format(monthlyOutflow)}</p>
          <p className="mt-1 text-xs text-muted-foreground">{active.length} active</p>
        </div>
        <div className="rounded-xl border p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Landmark className="size-4" />Principal still owed</div>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{format(totalOutstanding)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Across {running.length} EMI{running.length === 1 ? "" : "s"}</p>
        </div>
        <div className="rounded-xl border p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><CalendarClock className="size-4" />Next EMI</div>
          {upcoming ? (
            <>
              <p className="mt-2 text-lg font-semibold">{formatDate(upcoming.date)}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">{upcoming.emi.name} · {format(upcoming.emi.emiAmount)}</p>
            </>
          ) : (
            <p className="mt-2 text-lg font-semibold">Nothing due</p>
          )}
        </div>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Running</h2>
            <p className="text-sm text-muted-foreground">Installments post as pending transactions on each due date.</p>
          </div>
          {addDrawer()}
        </div>
        {running.length ? (
          <div className="grid gap-3 xl:grid-cols-2">
            {running.map((emi) => (
              <EmiCard
                key={emi.id}
                emi={emi}
                account={accountById.get(emi.accountId)}
                payFrom={emi.paymentAccountId ? accountById.get(emi.paymentAccountId)?.name ?? "Account removed" : "Cash / Untracked"}
                pending={pendingId === emi.id}
                unrecordedPaid={unrecorded(emi)}
                onRecordPaid={recordPaid(emi)}
                onSchedule={() => setScheduleFor(emi)}
                onEdit={() => openEdit(emi)}
                onToggle={() =>
                  void run(emi.id, setEmiStatus(emi.id, emi.status === "active" ? "paused" : "active"),
                    emi.status === "active" ? "EMI paused" : "EMI resumed")
                }
                onClose={() => void run(emi.id, setEmiStatus(emi.id, "closed"), "EMI marked as closed")}
                onDelete={() => setDeleteTarget(emi)}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            No running EMIs. Nice work.
          </p>
        )}
      </section>

      {completed.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Completed</h2>
          <div className="grid gap-3 xl:grid-cols-2">
            {completed.map((emi) => (
              <EmiCard
                key={emi.id}
                emi={emi}
                account={accountById.get(emi.accountId)}
                payFrom={emi.paymentAccountId ? accountById.get(emi.paymentAccountId)?.name ?? "Account removed" : "Cash / Untracked"}
                pending={pendingId === emi.id}
                unrecordedPaid={unrecorded(emi)}
                onRecordPaid={recordPaid(emi)}
                onSchedule={() => setScheduleFor(emi)}
                onEdit={() => openEdit(emi)}
                onDelete={() => setDeleteTarget(emi)}
              />
            ))}
          </div>
        </section>
      )}

      <EmiScheduleSheet emi={scheduleFor} payments={payments} onOpenChange={(open) => !open && setScheduleFor(null)} />

      {editing && (
        <EmiFormDrawer
          key={editing.session}
          mode="edit"
          emi={editing.emi}
          open={editOpen}
          onOpenChange={setEditOpen}
          postedCount={postedCount.get(editing.emi.id) ?? 0}
          postedThrough={postedThrough.get(editing.emi.id) ?? 0}
          accounts={accounts}
          categoryGroups={categoryGroups}
          onSubmit={(input: EmiInput) => run(editing.emi.id, updateEmi(editing.emi.id, input), "EMI updated", true)}
        />
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the EMI plan and stops future installments. Transactions already posted
              {deleteTarget?.kind === "loan" ? " and the loan account" : ""} are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleteTarget) void run(deleteTarget.id, deleteEmi(deleteTarget.id), "EMI deleted")
                setDeleteTarget(null)
              }}
            >
              Delete EMI
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function EmiCard({
  emi,
  account,
  payFrom,
  pending,
  unrecordedPaid,
  onRecordPaid,
  onSchedule,
  onEdit,
  onToggle,
  onClose,
  onDelete,
}: {
  emi: Emi
  account: Account | undefined
  payFrom: string
  pending: boolean
  unrecordedPaid: number
  onRecordPaid: () => void
  onSchedule: () => void
  onEdit: () => void
  onToggle?: () => void
  onClose?: () => void
  onDelete: () => void
}) {
  const { format } = useCurrency()
  const progress = Math.round((emi.installmentsPaid / emi.tenureMonths) * 100)
  const next = nextEmiDueDate(emi)
  const endsOn = emiDueDate(emi.firstDueDate, emi.tenureMonths)
  const Icon = emi.kind === "loan" ? Landmark : CreditCard

  return (
    <div className={cn("rounded-xl border p-4", emi.status === "paused" && "bg-muted/30", emi.status === "closed" && "opacity-75")}>
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Icon className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="truncate text-left font-medium hover:underline" onClick={onSchedule}>
              {emi.name}
            </button>
            <Badge variant="outline">{emiKindLabels[emi.kind]}</Badge>
            {emi.status !== "active" && (
              <Badge variant="secondary">{emi.status === "paused" ? "Paused" : "Closed"}</Badge>
            )}
          </div>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            {format(emi.emiAmount)}
            <span className="text-sm font-normal text-muted-foreground"> / month</span>
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" disabled={pending} />}>
            <MoreHorizontal />
            <span className="sr-only">Actions for {emi.name}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onSchedule}>View schedule</DropdownMenuItem>
            <DropdownMenuItem onClick={onEdit}>Edit details</DropdownMenuItem>
            {unrecordedPaid > 0 && (
              <DropdownMenuItem onClick={onRecordPaid}>
                Add {unrecordedPaid} paid EMI{unrecordedPaid === 1 ? "" : "s"} to transactions
              </DropdownMenuItem>
            )}
            {onToggle && (
              <DropdownMenuItem onClick={onToggle}>{emi.status === "active" ? "Pause EMI" : "Resume EMI"}</DropdownMenuItem>
            )}
            {onClose && <DropdownMenuItem onClick={onClose}>Mark as closed</DropdownMenuItem>}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDelete}>Delete EMI</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {unrecordedPaid > 0 && (
        <button
          type="button"
          onClick={onRecordPaid}
          disabled={pending}
          className="mt-3 w-full rounded-lg border border-dashed px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:bg-muted/50 disabled:opacity-50"
        >
          {unrecordedPaid} paid EMI{unrecordedPaid === 1 ? " isn't" : "s aren't"} in your transactions.{" "}
          <span className="font-medium text-primary">Add {unrecordedPaid === 1 ? "it" : "them"}</span>
        </button>
      )}

      <div className="mt-4">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{emi.installmentsPaid} of {emi.tenureMonths} paid</span>
          <span>{progress}%</span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${emi.name} repayment progress`}>
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 border-t pt-3 text-xs sm:grid-cols-3">
        <div><p className="text-muted-foreground">Still owed</p><p className="mt-1 font-medium tabular-nums">{format(emi.outstandingPrincipal)}</p></div>
        <div><p className="text-muted-foreground">Next EMI</p><p className="mt-1 font-medium">{emi.status === "paused" ? "Paused" : next ? formatDate(next) : "—"}</p></div>
        <div><p className="text-muted-foreground">Ends</p><p className="mt-1 font-medium">{formatDate(endsOn)}</p></div>
        <div><p className="text-muted-foreground">Interest</p><p className="mt-1 font-medium">{emi.annualRate ? `${emi.annualRate}% p.a.` : "No-cost"}</p></div>
        <div className="min-w-0"><p className="text-muted-foreground">{emi.kind === "loan" ? "Loan account" : "Card"}</p><p className="mt-1 truncate font-medium">{account?.name ?? "Account removed"}</p></div>
        {emi.kind === "loan" && (
          <div className="min-w-0"><p className="text-muted-foreground">Paid from</p><p className="mt-1 truncate font-medium">{payFrom}</p></div>
        )}
      </div>
    </div>
  )
}
