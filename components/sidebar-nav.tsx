"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ElementType } from "react";
import {
  LayoutDashboard,
  CalendarDays,
  Wallet,
  ReceiptText,
  BookOpen,
  FileText,
  ShieldCheck,
  FolderLock,
  Settings,
  Sparkles,
  UploadCloud,
  CreditCard,
  ScrollText,
} from "lucide-react";

/**
 * Counts sourced from the advisor's proactive checks. The shell server-side-
 * fetches them once per nav render so the sidebar can show urgency at a glance
 * without each nav item making its own DB call.
 */
export interface SidebarBadges {
  /** Number of "critical" advisor items — shown as a red pill on /advisor. */
  advisorCritical?: number;
  /** Number of "warning" advisor items — shown as amber if no criticals. */
  advisorWarning?: number;
}

const NAV_GROUPS: Array<{
  label: string;
  items: Array<{ href: string; label: string; icon: ElementType; color: string }>;
}> = [
  {
    label: "Today",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard, color: "text-violet-500" },
      { href: "/calendar", label: "Calendar", icon: CalendarDays, color: "text-blue-500" },
    ],
  },
  {
    label: "Money",
    items: [
      { href: "/upload", label: "Import Documents", icon: UploadCloud, color: "text-teal-500" },
      { href: "/income", label: "Income & FX", icon: Wallet, color: "text-emerald-500" },
      { href: "/invoices", label: "Service Invoices", icon: ReceiptText, color: "text-orange-500" },
      { href: "/expenses", label: "Expenses", icon: CreditCard, color: "text-rose-500" },
      { href: "/cwt", label: "Withholding (2307)", icon: ScrollText, color: "text-amber-500" },
    ],
  },
  {
    label: "Books",
    items: [
      { href: "/books", label: "Books & Statements", icon: BookOpen, color: "text-sky-500" },
    ],
  },
  {
    label: "Filings",
    items: [
      { href: "/filings", label: "BIR Forms", icon: FileText, color: "text-indigo-500" },
      { href: "/contributions", label: "SSS / PhilHealth / Pag-IBIG", icon: ShieldCheck, color: "text-purple-500" },
    ],
  },
  {
    label: "Advisor",
    items: [{ href: "/advisor", label: "CPA Advisor", icon: Sparkles, color: "text-amber-500" }],
  },
  {
    label: "Other",
    items: [
      { href: "/vault", label: "Vault", icon: FolderLock, color: "text-slate-500" },
      { href: "/settings", label: "Settings", icon: Settings, color: "text-slate-400" },
    ],
  },
];

function NavItem({
  href,
  label,
  icon: Icon,
  color,
  badge,
}: {
  href: string;
  label: string;
  icon: ElementType;
  color: string;
  badge?: { count: number; tone: "critical" | "warning" } | null;
}) {
  const pathname = usePathname();
  const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <Link
      href={href}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
        isActive
          ? "bg-primary/10 text-foreground font-medium"
          : "text-muted-foreground hover:text-foreground hover:bg-muted"
      }`}
    >
      <Icon className={`h-4 w-4 shrink-0 ${color}`} />
      <span className="truncate flex-1">{label}</span>
      {badge && badge.count > 0 && (
        <span
          className={`shrink-0 min-w-[1.25rem] h-5 px-1.5 inline-flex items-center justify-center rounded-full text-[10px] font-bold ${
            badge.tone === "critical"
              ? "bg-destructive text-destructive-foreground"
              : "bg-amber-500 text-white"
          }`}
          aria-label={`${badge.count} ${badge.tone} advisor alert${badge.count === 1 ? "" : "s"}`}
        >
          {badge.count}
        </span>
      )}
    </Link>
  );
}

export function SidebarNav({ badges }: { badges?: SidebarBadges }) {
  const advisorBadge = badges?.advisorCritical
    ? { count: badges.advisorCritical, tone: "critical" as const }
    : badges?.advisorWarning
      ? { count: badges.advisorWarning, tone: "warning" as const }
      : null;

  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          <div className="px-3 mb-1.5 text-[11px] font-semibold text-muted-foreground/60">
            {group.label}
          </div>
          <ul className="space-y-0.5">
            {group.items.map((item) => (
              <li key={item.href}>
                <NavItem
                  href={item.href}
                  label={item.label}
                  icon={item.icon}
                  color={item.color}
                  badge={item.href === "/advisor" ? advisorBadge : null}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
