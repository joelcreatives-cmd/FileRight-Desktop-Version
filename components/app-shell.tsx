import Link from "next/link";
import { ReactNode } from "react";
import {
  Bell,
  Clock,
  CheckCircle2,
  XCircle,
  TrendingUp,
  ShieldCheck,
} from "lucide-react";
import { UrgentReminderModal } from "@/components/urgent-reminder-modal";
import { SidebarNav } from "@/components/sidebar-nav";
import { MobileNav } from "@/components/mobile-nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { prisma } from "@/lib/db";
import {
  classifyDeadline,
  filterByRegistration,
  filterByPeriodEnded,
  applyOverrides,
} from "@/lib/bir/deadlines";
import { incomeTaxDeadlines } from "@/lib/rules/deadlines-server";
import { getAdvisorUrgentCount } from "@/lib/advisor/checks";
import { phpFormat, currentTaxableYearPh } from "@/lib/format";
import { getInitials, getFirstName, getDisplayName } from "@/lib/profile-utils";
import { computeEightPercentOnYtd } from "@/lib/tax/eight-percent";

function getGreeting(now: Date): string {
  const phHour = (now.getUTCHours() + 8) % 24;
  if (phHour >= 5 && phHour < 12) return "Good morning";
  if (phHour >= 12 && phHour < 18) return "Good afternoon";
  return "Good evening";
}

export async function AppShell({ children }: { children: ReactNode }) {
  const today = new Date();
  // Taxable year by Philippine wall-clock, not UTC — otherwise after ~4pm PH on
  // Dec 31 (= midnight UTC Jan 1) the YTD year/aggregate would jump a year early.
  const ty = currentTaxableYearPh();

  const [profile, filedReturns, ytdAggregate, overdueFilings, overrides, advisorCounts] =
    await Promise.all([
      prisma.taxpayerProfile.findFirst(),
      prisma.filing.findMany({
        where: { status: { in: ["filed", "amended"] } },
      }),
      prisma.payment.aggregate({
        _sum: { grossPHP: true },
        where: { receivedAt: { gte: new Date(Date.UTC(ty, 0, 1)) } },
      }),
      prisma.filing.findMany({
        where: { status: "overdue" },
        orderBy: { dueDate: "asc" },
      }),
      prisma.deadlineOverride.findMany(),
      // Sidebar badge — pulls the same proactive-check pipeline as /advisor
      getAdvisorUrgentCount(),
    ]);

  const ytdGross = ytdAggregate._sum.grossPHP ?? 0;
  const taxDue = computeEightPercentOnYtd(ytdGross, profile?.mixedIncomeEarner ?? false);
  const thresholdRemaining = Math.max(0, 3_000_000 - ytdGross);

  const regDate = profile?.registrationDate ?? new Date();
  const filedKey = new Set(
    filedReturns.map((f) => `${f.form}-${f.taxableYear}-${f.quarter ?? 0}`)
  );

  const rawDeadlines = filterByPeriodEnded(
    filterByRegistration(
      [
        ...incomeTaxDeadlines(ty - 1),
        ...incomeTaxDeadlines(ty),
        ...incomeTaxDeadlines(ty + 1),
      ],
      regDate
    ),
    today
  ).filter(
    (d) => !filedKey.has(`${d.form}-${d.taxableYear}-${d.quarter ?? 0}`)
  );

  const allDeadlines = applyOverrides(rawDeadlines, overrides);

  const classified = allDeadlines
    .map((d) => ({ d, c: classifyDeadline(d, today) }))
    .sort((a, b) => a.c.daysUntil - b.c.daysUntil);

  const nextDeadline = classified[0] ?? null;

  const urgentDeadlines = classified
    .filter((x) => x.c.daysUntil >= 0 && x.c.daysUntil <= 14)
    .map(({ d, c }) => ({
      label: d.label,
      taxableYear: d.taxableYear,
      effectiveDate: d.effectiveDate.toISOString().slice(0, 10),
      daysUntil: c.daysUntil,
      bucket: c.bucket,
    }));

  const greeting = getGreeting(today);
  const firstName = profile?.fullName ? getFirstName(profile.fullName) : "there";
  const initials = profile?.fullName ? getInitials(profile.fullName) : "?";
  const displayName = profile?.fullName ? getDisplayName(profile.fullName) : "—";
  const regimeLabel = profile?.regime === "EIGHT_PERCENT" ? "8% Flat Rate" : "Graduated";
  const rdoLabel = profile?.rdoCode ? `RDO ${profile.rdoCode}` : "";
  const corCorrected = profile?.corCorrected ?? false;
  const overdueCount = overdueFilings.length;
  const isStreamlined = profile?.displayMode === "STREAMLINED";

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col bg-sidebar shrink-0 shadow-[1px_0_0_0_rgba(0,0,0,0.04),_4px_0_16px_rgba(0,0,0,0.02)]">
        <div className="flex h-16 items-center px-5 border-b gap-3 shrink-0">
          <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center shrink-0 shadow-sm">
            <ShieldCheck className="h-4 w-4 text-primary-foreground" />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-sm tracking-tight text-foreground leading-tight flex items-center gap-1.5">
              FileRight
              {isStreamlined && (
                <Link
                  href="/settings"
                  title="Streamlined display mode active — click to change in Settings"
                  className="inline-flex items-center rounded-full bg-primary/10 text-primary px-1.5 py-0 text-[9px] font-semibold uppercase tracking-wider hover:bg-primary/15 transition-colors"
                >
                  Streamlined
                </Link>
              )}
            </span>
            <span className="text-[10px] text-muted-foreground tracking-wide truncate">
              {regimeLabel}{rdoLabel ? ` · ${rdoLabel}` : ""}
            </span>
          </div>
        </div>

        <SidebarNav
          badges={{
            advisorCritical: advisorCounts.critical,
            advisorWarning: advisorCounts.warning,
          }}
        />

        <div className="border-t p-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">{displayName}</div>
              <div className="font-mono text-[10px] text-muted-foreground">
                {profile?.tin ?? "—"}
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Top bar */}
        <header className="flex h-16 items-center justify-between px-4 bg-card shrink-0 shadow-[0_1px_0_0_rgba(0,0,0,0.04),_0_2px_8px_rgba(0,0,0,0.02)] md:px-6">
          <div className="flex items-center gap-2 min-w-0">
            <MobileNav
              badges={{
                advisorCritical: advisorCounts.critical,
                advisorWarning: advisorCounts.warning,
              }}
              regimeLabel={regimeLabel}
              rdoLabel={rdoLabel}
              displayName={displayName}
              tin={profile?.tin ?? "—"}
              initials={initials}
            />
            <div className="min-w-0">
              <p className="font-semibold text-foreground truncate">
                {greeting}, {firstName}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {today.toLocaleDateString("en-PH", {
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                  timeZone: "Asia/Manila",
                })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/calendar"
              title="View deadlines"
              aria-label={
                overdueCount > 0 || !corCorrected
                  ? "View deadlines — items need your attention"
                  : "View deadlines"
              }
              className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Bell className="h-5 w-5" />
              {(overdueCount > 0 || !corCorrected) && (
                <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-destructive border-2 border-card">
                  <span className="sr-only">Attention required</span>
                </span>
              )}
            </Link>
            <Link
              href="/settings"
              title="Settings"
              aria-label="Settings"
              className="h-9 w-9 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-sm font-bold transition-opacity hover:opacity-85"
            >
              {initials}
            </Link>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-6 md:p-8">{children}</main>
      </div>

      {/* Right panel */}
      <aside className="hidden xl:flex xl:w-72 xl:flex-col bg-card shrink-0 overflow-y-auto shadow-[-1px_0_0_0_rgba(0,0,0,0.04),_-4px_0_16px_rgba(0,0,0,0.02)]">
        <div className="p-5 space-y-6">
          {/* Next deadline */}
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground mb-3">
              Next Deadline
            </h3>
            {nextDeadline ? (
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  nextDeadline.c.bucket === "OVERDUE"
                    ? "border-destructive/40 bg-destructive/5"
                    : nextDeadline.c.bucket === "T_3" ||
                      nextDeadline.c.bucket === "TODAY"
                    ? "border-amber-400/40 bg-amber-50"
                    : "border-border bg-background"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm leading-tight">
                      {nextDeadline.d.label}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Taxable Year {nextDeadline.d.taxableYear}
                    </p>
                  </div>
                  <div
                    className={`shrink-0 text-xs font-bold px-2 py-1 rounded-md ${
                      nextDeadline.c.bucket === "OVERDUE"
                        ? "bg-destructive/15 text-destructive"
                        : nextDeadline.c.bucket === "T_3" ||
                          nextDeadline.c.bucket === "TODAY"
                        ? "bg-amber-100 text-amber-700"
                        : "bg-primary/10 text-primary"
                    }`}
                  >
                    {nextDeadline.c.bucket === "OVERDUE"
                      ? `${Math.abs(nextDeadline.c.daysUntil)}d overdue`
                      : nextDeadline.c.daysUntil === 0
                      ? "today"
                      : `${nextDeadline.c.daysUntil}d left`}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  Due{" "}
                  {nextDeadline.d.effectiveDate.toLocaleDateString("en-PH", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border bg-background p-4 text-sm text-muted-foreground">
                No upcoming deadlines
              </div>
            )}
          </div>

          {/* Divider */}
          <div className="border-t" />

          {/* YTD stats */}
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground mb-3">
              Year-to-Date {ty}
            </h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <TrendingUp className="h-3.5 w-3.5" />
                  Gross receipts
                </div>
                <span className="font-mono text-sm font-semibold">
                  {phpFormat(ytdGross)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">
                  Income tax due
                </span>
                <span className="font-mono text-sm font-semibold text-primary">
                  {phpFormat(taxDue)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">
                  Threshold remaining
                </span>
                <span className="font-mono text-sm font-semibold">
                  {phpFormat(thresholdRemaining)}
                </span>
              </div>

              {/* VAT threshold progress bar */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>VAT threshold (₱3M)</span>
                  <span>{Math.round((ytdGross / 3_000_000) * 100)}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      ytdGross >= 2_850_000
                        ? "bg-destructive"
                        : ytdGross >= 2_500_000
                        ? "bg-amber-500"
                        : "bg-primary"
                    }`}
                    style={{
                      width: `${Math.min(100, (ytdGross / 3_000_000) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Divider */}
          <div className="border-t" />

          {/* Compliance status */}
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground mb-3">
              Compliance
            </h3>
            <div className="space-y-2">
              <ComplianceItem
                label="COR correction (Form 1905)"
                ok={corCorrected}
                failLabel={`Pending — file at ${rdoLabel || "your RDO"}`}
              />
              <ComplianceItem
                label="No overdue filings"
                ok={overdueCount === 0}
                failLabel={`${overdueCount} return${overdueCount === 1 ? "" : "s"} overdue`}
              />
              <ComplianceItem
                label="Below VAT threshold"
                ok={ytdGross < 3_000_000}
                failLabel="Threshold exceeded — register for VAT"
              />
            </div>
          </div>
        </div>
      </aside>

      <UrgentReminderModal deadlines={urgentDeadlines} />
    </div>
  );
}

function ComplianceItem({
  label,
  ok,
  failLabel,
}: {
  label: string;
  ok: boolean;
  failLabel: string;
}) {
  return (
    <div className="flex items-start gap-2">
      {ok ? (
        <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
      ) : (
        <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
      )}
      <div className="min-w-0">
        <p className={`text-sm ${ok ? "text-muted-foreground" : "text-foreground"}`}>
          {label}
        </p>
        {!ok && (
          <p className="text-xs text-destructive mt-0.5">{failLabel}</p>
        )}
      </div>
    </div>
  );
}
