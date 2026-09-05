"use client"

import * as React from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { endOfDay, startOfDay } from "date-fns"

import {
  addTransaction,
  bulkUpdateTransactions,
  deleteTransaction,
  getTransactionsData,
  splitTransaction,
  updateTransaction,
} from "@/app/(dashboard)/transactions/actions"
import { Account } from "@/lib/accounts"
import { Goal } from "@/lib/goals"
import { queryKeys } from "@/lib/query-keys"
import { Tag } from "@/lib/tags"
import { CategoryGroup } from "@/lib/categories"
import { CategoryRule, Transaction, UNCATEGORIZED } from "@/lib/transactions"
import { notify, toast } from "@/components/ui/toast"
import { SummaryCards } from "@/components/transactions/summary-cards"
import { BulkEditDrawer, BulkEditPatch } from "@/components/transactions/bulk-edit-drawer"
import { EditTransactionDrawer } from "@/components/transactions/edit-transaction-drawer"
import { LedgerFilters, LedgerToolbar, emptyLedgerFilters } from "@/components/transactions/ledger-toolbar"
import { LedgerSort, LedgerTable } from "@/components/transactions/ledger-table"
import { SplitTransactionDialog } from "@/components/transactions/split-transaction-dialog"
import { TransactionDetailSheet } from "@/components/transactions/transaction-detail-sheet"
import { TransferDrawer } from "@/components/transactions/transfer-drawer"

const LEDGER_STATE_KEY = "zent-transaction-ledger-state"

function restoreLedgerState(value: string): { filters: LedgerFilters; sort: LedgerSort } | null {
  try {
    const parsed = JSON.parse(value) as { filters?: LedgerFilters & { dateRange?: { from?: string; to?: string } }; sort?: LedgerSort }
    if (!parsed.filters) return null
    return {
      filters: {
        ...emptyLedgerFilters(),
        ...parsed.filters,
        dateRange: parsed.filters.dateRange?.from ? {
          from: new Date(parsed.filters.dateRange.from),
          to: parsed.filters.dateRange.to ? new Date(parsed.filters.dateRange.to) : undefined,
        } : undefined,
      },
      sort: parsed.sort ?? "date-desc",
    }
  } catch {
    return null
  }
}

function matchesFilters(txn: Transaction, filters: LedgerFilters) {
  if (filters.search) {
    const q = filters.search.toLowerCase()
    const haystack = `${txn.merchantName ?? ""} ${txn.description} ${txn.notes ?? ""}`.toLowerCase()
    if (!haystack.includes(q)) return false
  }

  const payee = txn.merchantName?.trim() || "Uncategorized"
  if (filters.payees.length && !filters.payees.includes(payee)) {
    return false
  }

  if (filters.statuses.length && !filters.statuses.includes(txn.status)) {
    return false
  }

  if (filters.categories.length) {
    const key = txn.category ?? UNCATEGORIZED
    if (!filters.categories.includes(key)) return false
  }

  if (
    filters.accountIds.length &&
    !filters.accountIds.includes(txn.accountId) &&
    !(txn.transferToAccountId && filters.accountIds.includes(txn.transferToAccountId))
  ) {
    return false
  }

  if (filters.dateRange?.from) {
    const date = new Date(`${txn.date}T00:00:00`)
    const from = startOfDay(filters.dateRange.from)
    const to = endOfDay(filters.dateRange.to ?? filters.dateRange.from)
    if (date < from || date > to) return false
  }

  const min = filters.amount.min ? Number.parseFloat(filters.amount.min) : undefined
  const max = filters.amount.max ? Number.parseFloat(filters.amount.max) : undefined
  if (min != null && !Number.isNaN(min) && txn.amount < min) return false
  if (max != null && !Number.isNaN(max) && txn.amount > max) return false

  return true
}

export function TransactionsPageContent({
  transactions: initialTransactions,
  initialDetailId,
  initialAccountId,
  initialAddOpen,
  rules,
  accounts,
  goals,
  tags,
  categoryGroups,
  merchants,
}: {
  transactions: Transaction[]
  initialDetailId?: string
  initialAccountId?: string
  initialAddOpen?: boolean
  rules: CategoryRule[]
  accounts: Account[]
  goals: Goal[]
  tags: Tag[]
  categoryGroups: CategoryGroup[]
  merchants: string[]
}) {
  const queryClient = useQueryClient()
  const { data: transactions } = useQuery({
    queryKey: queryKeys.transactions,
    queryFn: getTransactionsData,
    initialData: initialTransactions,
  })
  const [filters, setFilters] = React.useState<LedgerFilters>(() => ({
    ...emptyLedgerFilters(),
    accountIds:
      initialAccountId && accounts.some((account) => account.id === initialAccountId)
        ? [initialAccountId]
        : [],
  }))
  const [sort, setSort] = React.useState<LedgerSort>("date-desc")
  const [ledgerStateReady, setLedgerStateReady] = React.useState(false)
  const [selected, setSelected] = React.useState<Record<string, boolean>>({})
  const [bulkEditOpen, setBulkEditOpen] = React.useState(false)
  const [detailId, setDetailId] = React.useState<string | null>(() =>
    initialDetailId &&
    initialTransactions.some((txn) => txn.id === initialDetailId)
      ? initialDetailId
      : null
  )
  const [editId, setEditId] = React.useState<string | null>(null)
  const [transferEditId, setTransferEditId] = React.useState<string | null>(null)
  const [splitId, setSplitId] = React.useState<string | null>(null)

  React.useEffect(() => {
    const restored = restoreLedgerState(window.sessionStorage.getItem(LEDGER_STATE_KEY) ?? "")
    if (restored) {
      setFilters((current) => ({
        ...restored.filters,
        accountIds: initialAccountId && accounts.some((account) => account.id === initialAccountId) ? [initialAccountId] : restored.filters.accountIds,
      }))
      setSort(restored.sort)
    }
    setLedgerStateReady(true)
  }, [accounts, initialAccountId])

  React.useEffect(() => {
    if (!ledgerStateReady) return
    window.sessionStorage.setItem(LEDGER_STATE_KEY, JSON.stringify({ filters, sort }))
  }, [filters, ledgerStateReady, sort])

  const filtered = React.useMemo(
    () => transactions.filter((txn) => matchesFilters(txn, filters)),
    [transactions, filters]
  )

  const selectedCount = Object.keys(selected).length
  const detailTransaction = transactions.find((t) => t.id === detailId) ?? null
  const editTransaction = transactions.find((t) => t.id === editId) ?? null
  const transferEditTransaction =
    transactions.find((t) => t.id === transferEditId) ?? null
  const splitTransactionRecord = transactions.find((t) => t.id === splitId) ?? null

  function openEdit(transaction: Transaction) {
    setDetailId(null)
    if (transaction.transferToAccountId) {
      setTransferEditId(transaction.id)
    } else {
      setEditId(transaction.id)
    }
  }

  function invalidate() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.transactions }),
      queryClient.invalidateQueries({ queryKey: queryKeys.creditCards }),
      queryClient.invalidateQueries({ queryKey: queryKeys.accounts }),
    ])
  }

  function handleDelete(id: string) {
    setSelected((prev) => {
      if (!(id in prev)) return prev
      const next = { ...prev }
      delete next[id]
      return next
    })
    if (detailId === id) setDetailId(null)
    if (editId === id) setEditId(null)
    if (transferEditId === id) setTransferEditId(null)
    void notify(deleteTransaction(id), "Transaction deleted").then(invalidate)
  }

  function handleSaveEdit(id: string, patch: Partial<Transaction>) {
    const previous = queryClient.getQueryData<Transaction[]>(queryKeys.transactions)
    queryClient.setQueryData<Transaction[]>(queryKeys.transactions, (current) =>
      current?.map((transaction) =>
        transaction.id === id ? { ...transaction, ...patch } : transaction
      )
    )
    void notify(updateTransaction(id, patch), "Transaction updated")
      .then(invalidate)
      .catch(() => queryClient.setQueryData(queryKeys.transactions, previous))
  }

  async function handleMarkReviewed(id: string) {
    const previous = queryClient.getQueryData<Transaction[]>(queryKeys.transactions)
    queryClient.setQueryData<Transaction[]>(queryKeys.transactions, (current) => current?.map((transaction) => transaction.id === id ? { ...transaction, status: "reviewed" } : transaction))
    try {
      await updateTransaction(id, { status: "reviewed" })
      toast.add({ title: "Transaction marked as reviewed", type: "success" })
      await invalidate()
    } catch (error) {
      queryClient.setQueryData(queryKeys.transactions, previous)
      toast.add({ title: error instanceof Error ? error.message : "Could not mark transaction as reviewed", type: "error" })
      throw error
    }
  }

  function handleSplit(original: Transaction, splits: Parameters<typeof splitTransaction>[1]) {
    setSplitId(null)
    if (detailId === original.id) setDetailId(null)
    if (editId === original.id) setEditId(null)
    void notify(splitTransaction(original.id, splits), "Transaction split").then(invalidate)
  }

  function handleBulkApply(patch: BulkEditPatch) {
    const ids = Object.keys(selected)
    setSelected({})
    void notify(
      bulkUpdateTransactions(ids, patch),
      `Updated ${ids.length} transaction${ids.length === 1 ? "" : "s"}`
    ).then(invalidate)
  }

  return (
    <>
      <SummaryCards transactions={filtered} accounts={accounts} />
      <div>
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-medium">All transactions</h2>
            <p className="text-sm text-muted-foreground">
              Search, filter, and manage every transaction across your accounts.
            </p>
          </div>
        </div>
        <LedgerToolbar
          filters={filters}
          onFiltersChange={setFilters}
          sort={sort}
          onSortChange={setSort}
          rules={rules}
          categoryGroups={categoryGroups}
          merchants={merchants}
          initialAddOpen={initialAddOpen}
          onAdd={(txn) =>
            void notify(addTransaction(txn), "Transaction added").then(invalidate)
          }
          accounts={accounts}
          transactions={transactions}
          selectedCount={selectedCount}
          onBulkEdit={() => setBulkEditOpen(true)}
          onClearSelection={() => setSelected({})}
        />
        <div className="mt-3">
          <LedgerTable
            data={filtered}
            sort={sort}
            selected={selected}
            onSelectedChange={setSelected}
            onRowClick={(txn) => setDetailId(txn.id)}
            onEdit={openEdit}
            onDelete={handleDelete}
            onMarkReviewed={handleMarkReviewed}
            onSplit={(txn) => setSplitId(txn.id)}
            accounts={accounts}
          />
        </div>
      </div>
      <TransactionDetailSheet
        key={detailTransaction?.id ?? "closed"}
        transaction={detailTransaction}
        open={!!detailId}
        onOpenChange={(open) => !open && setDetailId(null)}
        onEdit={openEdit}
        onDelete={handleDelete}
        onMarkReviewed={handleMarkReviewed}
        accounts={accounts}
      />
      <EditTransactionDrawer
        key={editTransaction ? `${editTransaction.id}:${editTransaction.date}` : "closed"}
        transaction={editTransaction}
        open={!!editId}
        onOpenChange={(open) => !open && setEditId(null)}
        onSave={handleSaveEdit}
        accounts={accounts}
        categoryGroups={categoryGroups}
        merchants={merchants}
      />
      <TransferDrawer
        accounts={accounts}
        open={!!transferEditId}
        onOpenChange={(open) => !open && setTransferEditId(null)}
        transaction={transferEditTransaction}
        onUpdate={handleSaveEdit}
      />
      <BulkEditDrawer
        count={selectedCount}
        open={bulkEditOpen}
        onOpenChange={setBulkEditOpen}
        onApply={handleBulkApply}
        accounts={accounts}
        categoryGroups={categoryGroups}
        merchants={merchants}
      />
      <SplitTransactionDialog
        transaction={splitTransactionRecord}
        open={!!splitId}
        onOpenChange={(open) => !open && setSplitId(null)}
        onSplit={handleSplit}
        accounts={accounts}
        goals={goals}
        tags={tags}
        categoryGroups={categoryGroups}
      />
    </>
  )
}
