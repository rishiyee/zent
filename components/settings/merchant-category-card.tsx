"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Tags } from "lucide-react"

import { setMerchantCategory } from "@/app/(dashboard)/settings/merchants/actions"
import { CategoryGroup } from "@/lib/categories"
import { queryKeys } from "@/lib/query-keys"
import { Transaction } from "@/lib/transactions"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import { CategorySelect } from "@/components/transactions/category-select"

const NO_DEFAULT = "__no-default__"

export function MerchantCategoryCard({
  name,
  defaultCategory,
  categoryGroups,
  transactions,
}: {
  name: string
  defaultCategory: string | null
  categoryGroups: CategoryGroup[]
  transactions: Transaction[]
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [value, setValue] = React.useState(defaultCategory)
  const [overwrite, setOverwrite] = React.useState(false)
  const [pending, startTransition] = React.useTransition()

  // Only offer categories matching the kinds of transactions this merchant has.
  const types = new Set(transactions.map((transaction) => transaction.type))
  const groups = categoryGroups.filter((group) => types.has(group.type))
  const eligible = transactions.filter((transaction) => !transaction.transferToAccountId)
  const uncategorizedCount = eligible.filter((transaction) => !transaction.category).length
  const differentCount = eligible.filter(
    (transaction) => transaction.category && transaction.category !== value
  ).length

  function save(next: string | null) {
    const previous = value
    setValue(next)
    startTransition(async () => {
      try {
        const updated = await setMerchantCategory(name, next, overwrite ? "all" : "uncategorized")
        toast.add({
          type: "success",
          title: next
            ? `${name} will now be categorized as ${next}`
            : `Removed the default category for ${name}`,
          description: updated
            ? `Updated ${updated} past transaction${updated === 1 ? "" : "s"}.`
            : undefined,
        })
        queryClient.invalidateQueries({ queryKey: queryKeys.merchantCategories })
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions })
        router.refresh()
      } catch (error) {
        setValue(previous)
        toast.add({
          type: "error",
          title: error instanceof Error ? error.message : "Couldn't save the default category",
        })
      }
    })
  }

  return (
    <section className="rounded-xl border p-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Tags className="size-4 text-muted-foreground" />
            Default category
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            New transactions from {name} are categorized automatically. Set it once and skip
            the manual step.
          </p>
        </div>
        <CategorySelect
          groups={groups}
          value={value ?? NO_DEFAULT}
          onValueChange={(next) => save(next === NO_DEFAULT ? null : next)}
          leadingOptions={[{ value: NO_DEFAULT, label: "No default" }]}
          placeholder="No default"
          className="w-full sm:w-64"
        />
      </div>
      <div className="mt-4 flex flex-col gap-1 border-t pt-4 text-sm">
        <div className="flex items-center gap-2">
          <Checkbox
            id="merchant-category-overwrite"
            checked={overwrite}
            disabled={pending}
            onCheckedChange={(checked) => setOverwrite(Boolean(checked))}
          />
          <Label htmlFor="merchant-category-overwrite" className="font-normal">
            Also recategorize past transactions that already have a category
          </Label>
        </div>
        <p className="pl-6 text-xs text-muted-foreground">
          {overwrite
            ? `All ${eligible.length} past transaction${eligible.length === 1 ? "" : "s"} will use the new category${differentCount ? ` (${differentCount} currently differ)` : ""}.`
            : uncategorizedCount
              ? `${uncategorizedCount} uncategorized past transaction${uncategorizedCount === 1 ? "" : "s"} will be filled in.`
              : "Past transactions keep their current category."}
        </p>
      </div>
    </section>
  )
}
