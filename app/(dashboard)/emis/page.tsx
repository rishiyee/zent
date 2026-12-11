import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ModeToggle } from "@/components/mode-toggle";
import { PrivacyToggle } from "@/components/privacy-toggle";
import { EmisView } from "@/components/emis/emis-view";
import { getAccounts } from "@/lib/data/accounts";
import { getCategoryGroups } from "@/lib/data/categories";
import { getEmiPayments, getEmis } from "@/lib/data/emis";

export default async function EmisPage() {
  const [emis, payments, accounts, categoryGroups] = await Promise.all([
    getEmis(),
    getEmiPayments(),
    getAccounts(),
    getCategoryGroups(),
  ]);

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4 max-md:sticky max-md:top-0 max-md:z-30 max-md:bg-background max-md:h-[calc(3.5rem+env(safe-area-inset-top))] max-md:pt-[env(safe-area-inset-top)]">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-2 h-4" />
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbPage>EMIs</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="ml-auto flex items-center gap-1">
          <PrivacyToggle />
          <ModeToggle />
        </div>
      </header>
      <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">EMIs</h1>
          <p className="text-sm text-muted-foreground">
            Track loan and credit card installments, what you still owe, and when each one ends.
          </p>
        </div>
        <EmisView emis={emis} payments={payments} accounts={accounts} categoryGroups={categoryGroups} />
      </div>
    </>
  );
}
