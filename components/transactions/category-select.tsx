"use client"

import * as React from "react"
import { ChevronsUpDown } from "lucide-react"

import { CategoryGroup } from "@/lib/categories"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"

export function CategorySelect({
  groups,
  value,
  onValueChange,
  placeholder = "Uncategorized",
  leadingOptions,
  className,
  size = "default",
}: {
  groups: CategoryGroup[]
  value: string | undefined
  onValueChange: (value: string) => void
  placeholder?: string
  leadingOptions?: { value: string; label: string }[]
  className?: string
  size?: "sm" | "default"
}) {
  const [open, setOpen] = React.useState(false)
  const categories = groups.flatMap((group) => group.categories)
  const selectedLeadingOption = leadingOptions?.find(
    (option) => option.value === value
  )
  const selectedCategory = categories.find((category) => category.name === value)
  const selectedLabel = selectedLeadingOption?.label ?? selectedCategory?.name

  function select(next: string) {
    onValueChange(next)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size={size}
            role="combobox"
            aria-expanded={open}
            className={cn(
              "justify-between font-normal",
              !selectedLabel && "text-muted-foreground",
              className
            )}
          />
        }
      >
        <span className="min-w-0 truncate">
          {selectedCategory ? `${selectedCategory.icon} ` : null}
          {selectedLabel ?? placeholder}
        </span>
        <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(22rem,calc(100vw-2rem))] gap-0 p-0"
      >
        <Command>
          <CommandInput placeholder="Search categories…" autoFocus />
          <CommandList>
            <CommandEmpty>No category found.</CommandEmpty>
            {leadingOptions?.length ? (
              <CommandGroup>
                {leadingOptions.map((option) => (
                  <CommandItem
                    key={option.value}
                    value={option.label}
                    data-checked={value === option.value}
                    onSelect={() => select(option.value)}
                  >
                    {option.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {groups.map((group) => (
              <CommandGroup key={group.id} heading={group.name}>
                {group.categories.map((category) => (
                  <CommandItem
                    key={category.id}
                    value={`${category.name} ${group.name}`}
                    data-checked={value === category.name}
                    onSelect={() => select(category.name)}
                  >
                    <span>{category.icon}</span>
                    <span className="truncate">{category.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
