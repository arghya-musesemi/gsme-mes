"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

const groups: { label: string; links: { href: string; label: string }[] }[] = [
  { label: "", links: [{ href: "/", label: "Dashboard" }] },
  {
    label: "Data",
    links: [
      { href: "/demand", label: "Demand" },
      { href: "/lots", label: "Lots / WIP" },
    ],
  },
  {
    label: "Configuration",
    links: [{ href: "/configuration", label: "Products & Vendors" }],
  },
  {
    label: "Planning",
    links: [{ href: "/plans", label: "Plan Runs" }],
  },
  {
    label: "Reports",
    links: [
      { href: "/reports/work-orders", label: "Work Orders" },
      { href: "/reports/build-plan", label: "Build Plan" },
      { href: "/reports/supply-projection", label: "Supply Projection" },
      { href: "/reports/capacity-utilization", label: "Capacity Utilization" },
    ],
  },
]

export function Nav() {
  const pathname = usePathname()
  return (
    <nav aria-label="Main" className="flex w-56 shrink-0 flex-col gap-5 border-r border-foreground/10 px-3 py-6">
      <div className="px-2 text-sm font-semibold tracking-tight">Phoenix MES</div>
      {groups.map((group) => (
        <div key={group.label || "root"} className="flex flex-col gap-1">
          {group.label && (
            <div className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {group.label}
            </div>
          )}
          <ul className="flex flex-col gap-1">
            {group.links.map((link) => {
              const active = pathname === link.href || (link.href !== "/" && pathname.startsWith(link.href))
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "block rounded-md px-2 py-1.5 text-sm transition-colors",
                      active ? "bg-foreground/10 font-medium" : "text-muted-foreground hover:bg-foreground/5",
                    )}
                  >
                    {link.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}
