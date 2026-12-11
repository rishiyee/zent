"use server"

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"
import { getMerchantCategories } from "@/lib/data/merchants"
import { merchantKey } from "@/lib/recurring"

export async function renameMerchant(oldName: string, newName: string) {
  const supabase = await createClient()
  const { error } = await supabase
    .from("transactions")
    .update({ merchant_name: newName })
    .eq("merchant_name", oldName)
  if (error) throw error

  const { error: scheduleError } = await supabase
    .from("recurring_schedules")
    .update({ merchant_name: newName, updated_at: new Date().toISOString() })
    .eq("merchant_name", oldName)
  if (scheduleError) throw scheduleError

  const { data: dismissals, error: dismissalFetchError } = await supabase
    .from("recurring_suggestion_dismissals")
    .select("transaction_type")
    .eq("merchant_key", merchantKey(oldName))
  if (dismissalFetchError) throw dismissalFetchError
  if (dismissals?.length) {
    const { error: dismissalError } = await supabase
      .from("recurring_suggestion_dismissals")
      .upsert(dismissals.map((item) => ({
        merchant_key: merchantKey(newName),
        transaction_type: item.transaction_type,
      })))
    if (dismissalError) throw dismissalError
    await supabase.from("recurring_suggestion_dismissals").delete().eq("merchant_key", merchantKey(oldName))
  }

  const oldKey = merchantKey(oldName)
  const newKey = merchantKey(newName)
  if (oldKey !== newKey) {
    const { data: mapping, error: mappingFetchError } = await supabase
      .from("merchant_categories")
      .select("category")
      .eq("merchant_key", oldKey)
      .maybeSingle()
    if (mappingFetchError) throw mappingFetchError
    if (mapping) {
      const { error: mappingError } = await supabase.from("merchant_categories").upsert({
        merchant_key: newKey,
        merchant_name: newName,
        category: mapping.category,
        updated_at: new Date().toISOString(),
      }, { ignoreDuplicates: true }) // merging into a merchant keeps its own default
      if (mappingError) throw mappingError
      await supabase.from("merchant_categories").delete().eq("merchant_key", oldKey)
    }
  }

  revalidatePath("/settings/merchants")
  revalidatePath("/transactions")
  revalidatePath("/")
}

export async function reassignMerchantToUncategorized(name: string) {
  const merchantName = name.trim()
  if (!merchantName) throw new Error("Merchant is required")
  const supabase = await createClient()
  const { error } = await supabase
    .from("transactions")
    .update({ merchant_name: null })
    .eq("merchant_name", merchantName)
  if (error) throw error

  revalidatePath("/", "layout")
  revalidatePath("/settings/merchants")
  revalidatePath("/recurring")
  revalidatePath("/transactions")
}

export async function reassignMerchantsToUncategorized(names: string[]) {
  const merchantNames = [...new Set(names.map((name) => name.trim()).filter(Boolean))]
  if (!merchantNames.length) throw new Error("Select at least one merchant")

  const supabase = await createClient()
  const { error } = await supabase
    .from("transactions")
    .update({ merchant_name: null })
    .in("merchant_name", merchantNames)
  if (error) throw error

  revalidatePath("/", "layout")
  revalidatePath("/merchants")
  revalidatePath("/settings/merchants")
  revalidatePath("/recurring")
  revalidatePath("/transactions")
}

function ilikeExact(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

export async function getMerchantCategoriesData() {
  return getMerchantCategories()
}

/**
 * Sets (or clears, when category is null) the default category for a merchant.
 * apply: "uncategorized" fills past transactions that have no category,
 * "all" overwrites every past transaction for the merchant, "none" leaves history alone.
 * Returns how many past transactions were updated.
 */
export async function setMerchantCategory(
  name: string,
  category: string | null,
  apply: "none" | "uncategorized" | "all" = "uncategorized"
) {
  const merchantName = name.trim()
  if (!merchantName || merchantName.toLowerCase() === "uncategorized") {
    throw new Error("Merchant is required")
  }
  const supabase = await createClient()
  const key = merchantKey(merchantName)

  if (category === null) {
    const { error } = await supabase.from("merchant_categories").delete().eq("merchant_key", key)
    if (error) throw error
  } else {
    const { error } = await supabase.from("merchant_categories").upsert({
      merchant_key: key,
      merchant_name: merchantName,
      category,
      updated_at: new Date().toISOString(),
    })
    if (error) throw error
  }

  let updated = 0
  if (category !== null && apply !== "none") {
    let query = supabase
      .from("transactions")
      .update({ category }, { count: "exact" })
      .ilike("merchant_name", ilikeExact(merchantName))
      .is("transfer_to_account_id", null)
    if (apply === "uncategorized") query = query.is("category", null)
    const { error, count } = await query
    if (error) throw error
    updated = count ?? 0
  }

  revalidatePath("/", "layout")
  revalidatePath("/merchants")
  revalidatePath("/settings/merchants")
  revalidatePath("/transactions")
  return updated
}
