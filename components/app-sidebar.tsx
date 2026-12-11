"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ArrowLeftRight,
  CalendarClock,
  CreditCard,
  Landmark,
  LayoutDashboard,
  PieChart,
  ChartNoAxesCombined,
  TrendingUp,
  PiggyBank,
  Receipt,
  Store,
  Tags,
  Wallet,
  X,
} from "lucide-react"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"

const nav = {
  overview: [
    { title: "Dashboard", url: "/", icon: LayoutDashboard },
    { title: "Transactions", url: "/transactions", icon: ArrowLeftRight },
    { title: "Accounts", url: "/accounts", icon: Wallet },
    { title: "Credit Cards", url: "/credit-cards", icon: CreditCard },
    { title: "EMIs", url: "/emis", icon: Landmark },
    { title: "Categories", url: "/categories", icon: Tags },
    { title: "Merchants", url: "/merchants", icon: Store },
    { title: "Reports", url: "/reports", icon: ChartNoAxesCombined },
    { title: "Investments", url: "/investments", icon: TrendingUp },
  ],
  planning: [
    { title: "Recurring", url: "/recurring", icon: CalendarClock },
    { title: "Budgets", url: "#", icon: PieChart },
    { title: "Savings Goals", url: "#", icon: PiggyBank },
    { title: "Invoices", url: "#", icon: Receipt },
  ],
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : [parts[0]]
  return letters.map((part) => part[0]?.toUpperCase() ?? "").join("") || "?"
}

export function AppSidebar({
  user,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  user: { email: string; name: string; avatarUrl?: string }
}) {
  const pathname = usePathname()
  const { isMobile, setOpenMobile } = useSidebar()

  function closeMobileSidebar() {
    if (isMobile) setOpenMobile(false)
  }

  return (
    <Sidebar id="app-navigation" collapsible="icon" {...props}>
      <SidebarHeader className="border-b border-sidebar-border p-3">
        <div className="flex items-center gap-2">
          <SidebarMenu className="flex-1">
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" render={<Link href="/" onClick={closeMobileSidebar} />}>
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Wallet className="size-4" />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">Zent</span>
                  <span className="truncate text-xs text-muted-foreground">
                    Personal Finance
                  </span>
                </div>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          {isMobile && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="after:absolute after:-inset-2"
              onClick={() => setOpenMobile(false)}
              aria-label="Close navigation"
            >
              <X />
            </Button>
          )}
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Overview</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {nav.overview.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    render={<Link href={item.url} onClick={closeMobileSidebar} />}
                    isActive={item.url !== "#" && (pathname === item.url || pathname.startsWith(`${item.url}/`))}
                    tooltip={item.title}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Planning</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {nav.planning.map((item) => {
                const disabled = item.url === "#"
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      render={disabled ? <span /> : <a href={item.url} onClick={closeMobileSidebar} />}
                      aria-disabled={disabled || undefined}
                      tooltip={disabled ? `${item.title} — coming soon` : item.title}
                    >
                      <item.icon />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              render={<Link href="/settings" onClick={closeMobileSidebar} />}
              isActive={pathname === "/settings"}
              tooltip="Settings"
            >
              <Avatar className="size-8 rounded-lg">
                {user.avatarUrl && (
                  <AvatarImage src={user.avatarUrl} alt={user.name} />
                )}
                <AvatarFallback className="rounded-lg">
                  {initials(user.name)}
                </AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">{user.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {user.email}
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
