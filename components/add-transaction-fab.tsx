"use client"

import { Plus } from "lucide-react"

import { Button } from "@/components/ui/button"

export function AddTransactionFab() {
  return (
    <div className="fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-40 flex justify-center px-4 sm:inset-x-auto sm:right-6 sm:justify-end sm:px-0">
      <Button
        size="lg"
        className="pointer-events-auto h-12 rounded-full px-5 shadow-lg"
        onClick={() => window.dispatchEvent(new Event("zent:add-transaction"))}
      >
        <Plus />
        Add transaction
      </Button>
    </div>
  )
}
