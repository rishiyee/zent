"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"

import { materializeEmis } from "@/app/(dashboard)/emis/actions"
import { materializeRecurringSchedules } from "@/app/(dashboard)/settings/merchants/recurring-actions"
import { localDateString } from "@/lib/emis"
import { queryKeys } from "@/lib/query-keys"

export function RecurringMaterializer() {
  const queryClient = useQueryClient()
  const router = useRouter()
  React.useEffect(() => {
    const localDate = localDateString()
    function refresh() {
      queryClient.invalidateQueries({ queryKey: queryKeys.transactions })
      queryClient.invalidateQueries({ queryKey: queryKeys.accounts })
      queryClient.invalidateQueries({ queryKey: queryKeys.creditCards })
    }
    void materializeRecurringSchedules(localDate).then((count) => {
      if (count) refresh()
    })
    void materializeEmis(localDate).then(
      (count) => {
        if (!count) return
        refresh()
        router.refresh()
      },
      (error) => console.error("Failed to post due EMIs", error)
    )
  }, [queryClient, router])
  return null
}
