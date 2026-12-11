"use client"

import * as React from "react"
import { format } from "date-fns"
import { Plus } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { getMerchantCategoriesData } from "@/app/(dashboard)/settings/merchants/actions"
import { queryKeys } from "@/lib/query-keys"
import { merchantKey } from "@/lib/recurring"
import { calculateExpression } from "@/lib/calculator"
import { useIsMobile } from "@/hooks/use-mobile"

import {
  CategoryRule,
  Transaction,
  TransactionAccountOption,
  matchRule,
} from "@/lib/transactions"
import { CategoryGroup, flattenCategoryNames } from "@/lib/categories"
import { Button } from "@/components/ui/button"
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
import {
  TransactionFormFields,
  TransactionFormValue,
  UNCATEGORIZED,
} from "@/components/transactions/transaction-form-fields"

function emptyForm(accounts: TransactionAccountOption[]): TransactionFormValue {
  return {
    date: undefined,
    description: "",
    category: UNCATEGORIZED,
    accountId: accounts[0]?.id ?? "CASH",
    type: "expense",
    amount: "",
    status: "reviewed",
    notes: "",
  }
}

function nextTransactionForm(
  current: TransactionFormValue
): TransactionFormValue {
  return {
    ...current,
    description: "",
    amount: "",
    notes: "",
  }
}

export function AddTransactionDrawer({
  onAdd,
  rules,
  accounts,
  categoryGroups,
  merchants,
  initialOpen = false,
  shortcutTarget = false,
  hideTrigger = false,
}: {
  onAdd: (transaction: Omit<Transaction, "id">) => void
  rules: CategoryRule[]
  accounts: TransactionAccountOption[]
  categoryGroups: CategoryGroup[]
  merchants: string[]
  initialOpen?: boolean
  shortcutTarget?: boolean
  hideTrigger?: boolean
}) {
  const [open, setOpen] = React.useState(initialOpen)
  const isMobile = useIsMobile()
  const [form, setForm] = React.useState<TransactionFormValue>(() => emptyForm(accounts))
  const formRef = React.useRef<HTMLFormElement>(null)
  // Category we filled in from the merchant's default; replaced again if the
  // merchant changes, but never overrides a category the user picked themselves.
  const autoCategoryRef = React.useRef<string | null>(null)
  const { data: merchantCategories } = useQuery({
    queryKey: queryKeys.merchantCategories,
    queryFn: () => getMerchantCategoriesData(),
    enabled: open,
  })

  function merchantDefault(description: string, type: TransactionFormValue["type"]) {
    const key = merchantKey(description)
    const category = key ? merchantCategories?.[key] : undefined
    if (!category) return null
    const valid = flattenCategoryNames(categoryGroups.filter((group) => group.type === type))
    return valid.includes(category) ? category : null
  }

  React.useEffect(() => {
    if (!shortcutTarget) return
    function openDrawer() {
      setOpen(true)
    }
    window.addEventListener("zent:add-transaction", openDrawer)
    return () => window.removeEventListener("zent:add-transaction", openDrawer)
  }, [shortcutTarget])

  React.useEffect(() => {
    if (!open) return
    function handleKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key !== "Enter") return
      event.preventDefault()
      formRef.current?.requestSubmit()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [open])

  function handleChange(patch: Partial<TransactionFormValue>) {
    setForm((f) => {
      const next = { ...f, ...patch }
      if (patch.category !== undefined) {
        autoCategoryRef.current = null
        return next
      }
      const userPicked =
        next.category !== UNCATEGORIZED && next.category !== autoCategoryRef.current
      if (userPicked || (patch.description === undefined && patch.type === undefined)) {
        return next
      }
      const suggestion = merchantDefault(next.description, next.type)
      if (suggestion) {
        autoCategoryRef.current = suggestion
        return { ...next, category: suggestion }
      }
      if (autoCategoryRef.current && next.category === autoCategoryRef.current) {
        autoCategoryRef.current = null
        return { ...next, category: UNCATEGORIZED }
      }
      return next
    })
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    const submitter = (event.nativeEvent as SubmitEvent).submitter as
      | HTMLButtonElement
      | null
    const addAnother = submitter?.value === "add-another"

    const amount = calculateExpression(form.amount)
    if (!form.description.trim() || amount === null || amount <= 0) {
      return
    }

    const category =
      form.category === UNCATEGORIZED
        ? (merchantDefault(form.description, form.type) ??
          matchRule(form.description, rules)?.category ??
          null)
        : form.category

    onAdd({
      date: format(form.date ?? new Date(), "yyyy-MM-dd"),
      merchantName: form.description.trim(),
      description: form.description.trim(),
      category,
      accountId: form.accountId,
      type: form.type,
      amount,
      status: form.status,
      source: "manual",
      notes: form.notes.trim() || undefined,
      goalId: null,
      tagIds: [],
      transferToAccountId: null,
    })

    if (addAnother) {
      setForm((current) => nextTransactionForm(current))
      window.requestAnimationFrame(() => {
        document.getElementById("description")?.focus()
      })
    } else {
      setForm(emptyForm(accounts))
      setOpen(false)
    }
  }

  return (
    <Drawer
      open={open}
      swipeDirection={isMobile ? "down" : "right"}
      showSwipeHandle={isMobile}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setForm(emptyForm(accounts))
      }}
    >
      {!hideTrigger && (
        <DrawerTrigger render={<Button size="sm" className="order-first w-full sm:order-none sm:w-auto" />}>
          <Plus />
          Add transaction
        </DrawerTrigger>
      )}
      <DrawerContent className="max-h-[calc(100dvh-1rem)]">
        <form ref={formRef} onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DrawerHeader className="border-b">
            <DrawerTitle>Add transaction</DrawerTitle>
            <DrawerDescription>
              Record a new income or expense, or log cash and other
              untracked activity. Press Ctrl/Cmd + Enter to save.
            </DrawerDescription>
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-8 [-webkit-overflow-scrolling:touch]">
            <div className="flex flex-col gap-4">
            <TransactionFormFields
              value={form}
              onChange={handleChange}
              accounts={accounts}
              categoryGroups={categoryGroups}
              merchants={merchants}
            />
            </div>
          </div>
          <DrawerFooter className="border-t bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="grid gap-2 sm:grid-cols-2">
              <Button type="submit" variant="outline" name="submit-action" value="add-another">
                <Plus />
                Save &amp; add another
              </Button>
              <Button type="submit" name="submit-action" value="save">
                Save transaction
              </Button>
            </div>
            <DrawerClose render={<Button variant="ghost" type="button" />}>
              Cancel
            </DrawerClose>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  )
}
