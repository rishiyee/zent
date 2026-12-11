import { createClient } from "@/lib/supabase/server"
import { merchantKey } from "@/lib/recurring"

export type Merchant = {
  name: string
  count: number
}

export async function getMerchants(): Promise<Merchant[]> {
  const supabase = await createClient()
  const [{ data, error }, { data: hidden, error: hiddenError }] = await Promise.all([
    supabase.from("transactions").select("merchant_name"),
    supabase.from("hidden_merchants").select("merchant_key"),
  ])
  if (error) throw error
  if (hiddenError) throw hiddenError

  const hiddenKeys = new Set((hidden ?? []).map((row) => row.merchant_key))
  const counts = new Map<string, number>()
  for (const row of data ?? []) {
    const name = row.merchant_name?.trim() || "Uncategorized"
    if (name !== "Uncategorized" && hiddenKeys.has(merchantKey(name))) continue
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }

  return Array.from(counts, ([name, count]) => ({ name, count })).sort(
    (a, b) => b.count - a.count
  )
}

/** Default category per merchant, keyed by merchantKey(name). */
export async function getMerchantCategories(): Promise<Record<string, string>> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("merchant_categories")
    .select("merchant_key, category")
  if (error) throw error
  return Object.fromEntries((data ?? []).map((row) => [row.merchant_key, row.category]))
}
