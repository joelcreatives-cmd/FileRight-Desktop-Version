import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Info,
  Sparkles,
  Scale,
  Wallet,
  FileWarning,
  BookOpen,
  ChevronRight,
  Flame,
  TrendingUp,
  CalendarClock,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { runProactiveChecks, summarizeChecks, sortChecksByUrgency } from "@/lib/advisor/checks";
import { KB_ARTICLES } from "@/content/kb/articles";
import { LiveRefresh } from "@/components/advisor/live-refresh";
import { phpFormat, monoNumber } from "@/lib/format";
import { getVisibility } from "@/lib/advisor/display-mode";
import { prisma } from "@/lib/db";
import type { AdvisorCheck, CheckSeverity } from "@/lib/advisor/types";

export const dynamic = "force-dynamic";

const WIZARDS = [
  {
    id: "late-filing",
    title: "Late Filing Resolution",
    description: "Compute penalties for an overdue return and get a step-by-step plan to resolve it.",
    icon: FileWarning,
    color: "text-red-500",
    bg: "bg-red-50",
  },
  {
    id: "deductibility",
    title: "Expense Deductibility Check",
    description: "Is this expense deductible? Answer two questions and get a BIR-cited verdict.",
    icon: Scale,
    color: "text-amber-500",
    bg: "bg-amber-50",
  },
  {
    id: "regime-decision",
    title: "Regime Comparison",
    description: "8% vs graduated — compare both with your actual numbers and get a recommendation.",
    icon: Sparkles,
    color: "text-violet-500",
    bg: "bg-violet-50",
  },
  {
    id: "receive-payment",
    title: "Receive Payment",
    description: "Log a new payment and instantly see its quarterly tax impact and VAT threshold status.",
    icon: Wallet,
    color: "text-emerald-500",
    bg: "bg-emerald-50",
  },
];

export default async function AdvisorPage() {
  const [checks, profile] = await Promise.all([
    runProactiveChecks(),
    prisma.taxpayerProfile.findFirst(),
  ]);
  const summary = summarizeChecks(checks);
  const sorted = sortChecksByUrgency(checks);
  const topCheck = sorted.find((c) => c.id === summary.topCheckId) ?? null;

  const visibility = getVisibility(profile);
  // Hide wizards that don't apply to this taxpayer when STREAMLINED.
  const visibleWizards = WIZARDS.filter((w) => {
    if (w.id === "regime-decision" && !visibility.showRegimeWizard) return false;
    if (w.id === "deductibility" && !visibility.showDeductibilityWizard) return false;
    return true;
  });

  return (
    <div className="space-y-10 max-w-4xl mx-auto">
      <LiveRefresh />
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">CPA Advisor</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Proactive checks · Decision-tree wizards · Knowledge base — fully deterministic, no AI required.
        </p>
      </div>

      {/* Top-priority headline — the single most actionable thing right now */}
      <PriorityHeadline summary={summary} topCheck={topCheck} />

      {/* Proactive check cards — already sorted by urgency */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-muted-foreground">Compliance Alerts</h2>
          <SummaryPills summary={summary} />
        </div>
        {sorted.map((check) => (
          <CheckCard key={check.id} check={check} />
        ))}
      </section>

      {/* Filing + Payment entry points — record-aware end-to-end guides */}
      <section className="flex flex-col gap-5">
        <Link href="/advisor/file-with-ebirforms" className="block">
          <Card className="hover:border-primary/40 hover:shadow-md transition-all cursor-pointer group">
            <CardContent className="pt-5 pb-5 flex items-start gap-4">
              <div className="h-10 w-10 rounded-lg bg-sky-50 dark:bg-sky-950/30 flex items-center justify-center shrink-0">
                <FileWarning className="h-5 w-5 text-sky-500" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-base group-hover:text-primary transition-colors">
                    How to file with eBIRForms
                  </h3>
                  <span className="text-[10px] font-semibold uppercase tracking-wider bg-primary/10 text-primary px-1.5 py-0.5 rounded">
                    Tailored to your records
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  End-to-end walkthrough — install eBIRForms, fill the right form with your actual
                  numbers, validate, submit, get the TRRC, pay via GCash/Maya/LandBank, and record
                  it back in the app. Picks the most urgent filing automatically.
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors mt-1" />
            </CardContent>
          </Card>
        </Link>

        <Link href="/advisor/pay-with-myeg" className="block">
          <Card className="hover:border-primary/40 hover:shadow-md transition-all cursor-pointer group">
            <CardContent className="pt-5 pb-5 flex items-start gap-4">
              <div className="h-10 w-10 rounded-lg bg-red-50 dark:bg-red-950/30 flex items-center justify-center shrink-0">
                <Wallet className="h-5 w-5 text-red-500" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-base group-hover:text-primary transition-colors">
                    How to pay with MyEG
                  </h3>
                  <span className="text-[10px] font-semibold uppercase tracking-wider bg-primary/10 text-primary px-1.5 py-0.5 rounded">
                    Auto-fills every field
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  Step-by-step myeg.ph walkthrough for an already-filed return. Every dropdown
                  value (Form Series, Form Type, Tax Type, Return Period) is pre-computed from
                  your records so you can&apos;t typo and mispost the payment.
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors mt-1" />
            </CardContent>
          </Card>
        </Link>
      </section>

      {/* Wizard launcher */}
      <section className="space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-muted-foreground">Decision Wizards</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Step-by-step guides that end with a definite answer and BIR citation.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {visibleWizards.map((w) => {
            const Icon = w.icon;
            return (
              <Link key={w.id} href={`/advisor/wizard/${w.id}`}>
                <Card className="h-full hover:border-primary/40 hover:shadow-md transition-all cursor-pointer group">
                  <CardContent className="pt-5 pb-5">
                    <div className={`h-9 w-9 rounded-lg ${w.bg} flex items-center justify-center mb-3`}>
                      <Icon className={`h-4.5 w-4.5 ${w.color}`} />
                    </div>
                    <h3 className="font-semibold text-sm group-hover:text-primary transition-colors">
                      {w.title}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      {w.description}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Knowledge base */}
      <section className="space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-muted-foreground">Knowledge Base</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            BIR rules and regulations, cited and applied to your registration.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {KB_ARTICLES.map((article) => (
            <Link key={article.slug} href={`/advisor/kb/${article.slug}`}>
              <Card className="h-full hover:border-primary/40 hover:shadow-md transition-all cursor-pointer group">
                <CardContent className="pt-5 pb-5">
                  <div className="flex items-start gap-3">
                    <BookOpen className="h-4 w-4 text-sky-500 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm group-hover:text-primary transition-colors">
                        {article.title}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        {article.summary}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {article.tags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-block rounded px-1.5 py-0.5 text-[10px] font-medium bg-muted text-muted-foreground"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------

/**
 * The single biggest "do this first" callout. Sits at the very top of the
 * advisor page so a glance answers "is there something on fire right now?".
 *
 * - All clear: emerald banner, "you're current", no further action.
 * - Top item exists: large card with the headline, the financial exposure
 *   (current total ₱X + ₱Y/day growth), and a direct CTA into the resolution
 *   wizard or filing page.
 */
function PriorityHeadline({
  summary,
  topCheck,
}: {
  summary: ReturnType<typeof summarizeChecks>;
  topCheck: AdvisorCheck | null;
}) {
  // Happy path — nothing actionable. Quiet, positive, no urgency.
  if (!topCheck || (summary.criticalCount === 0 && summary.warningCount === 0)) {
    return (
      <div className="rounded-2xl border border-emerald-300/40 bg-emerald-50/50 dark:bg-emerald-950/20 p-5 flex items-start gap-4">
        <div className="h-10 w-10 rounded-full bg-emerald-100 dark:bg-emerald-900/50 flex items-center justify-center shrink-0">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
        </div>
        <div className="min-w-0">
          <p className="font-semibold text-emerald-700 dark:text-emerald-400">
            You&apos;re fully current — no urgent action.
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            All BIR deadlines, books, and registration items are in order. Keep
            logging payments as they arrive; the advisor will speak up if
            anything starts drifting.
          </p>
        </div>
      </div>
    );
  }

  const isCritical = topCheck.severity === "critical";
  const u = topCheck.urgency;
  const hasMoney = u && ((u.taxDuePHP ?? 0) + (u.penaltyPHP ?? 0)) > 0;

  return (
    <div
      className={`rounded-2xl border p-5 ${
        isCritical
          ? "border-destructive/40 bg-destructive/5"
          : "border-amber-400/40 bg-amber-50 dark:bg-amber-950/20"
      }`}
    >
      <div className="flex items-start gap-4">
        <div
          className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 ${
            isCritical ? "bg-destructive/15" : "bg-amber-100 dark:bg-amber-900/50"
          }`}
        >
          {isCritical ? (
            <Flame className="h-5 w-5 text-destructive" />
          ) : (
            <CalendarClock className="h-5 w-5 text-amber-600" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                isCritical
                  ? "bg-destructive text-destructive-foreground"
                  : "bg-amber-500 text-white"
              }`}
            >
              {isCritical ? "Do this first" : "Due soon"}
            </span>
            {u?.daysLate != null && u.daysLate > 0 && (
              <span className="text-xs font-medium text-destructive">
                {u.daysLate} day{u.daysLate === 1 ? "" : "s"} overdue
              </span>
            )}
            {u?.dueDate && u.daysLate === 0 && (
              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                Due today · {u.dueDate}
              </span>
            )}
          </div>
          <p className="text-base font-semibold mt-1.5">{topCheck.title}</p>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            {topCheck.body}
          </p>

          {/* Money + accrual strip */}
          {hasMoney && u && (
            <div className="mt-3 grid grid-cols-2 md:grid-cols-3 gap-3 p-3 rounded-lg bg-background/60 border">
              <Metric
                label="Estimated total today"
                value={phpFormat((u.taxDuePHP ?? 0) + (u.penaltyPHP ?? 0))}
                tone="destructive"
              />
              {(u.penaltyPHP ?? 0) > 0 && (
                <Metric
                  label="of which penalty"
                  value={phpFormat(u.penaltyPHP ?? 0)}
                  tone="muted"
                />
              )}
              {(u.dailyAccrualPHP ?? 0) > 0 && (
                <Metric
                  label="Grows per day"
                  value={`${phpFormat(u.dailyAccrualPHP ?? 0)} /day`}
                  tone="warning"
                  icon={TrendingUp}
                />
              )}
            </div>
          )}

          {topCheck.action && (
            <div className="mt-4">
              <Link href={topCheck.action.href}>
                <Button
                  size="sm"
                  variant={isCritical ? "destructive" : "default"}
                  className="gap-1.5"
                >
                  {topCheck.action.label}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Aggregated exposure across all critical items */}
      {summary.criticalCount > 1 && (
        <p className="text-[11px] text-muted-foreground mt-4 pl-14">
          <span className="font-semibold text-destructive">
            +{summary.criticalCount - 1} more critical item
            {summary.criticalCount - 1 === 1 ? "" : "s"}
          </span>{" "}
          {summary.totalExposurePHP > 0 && (
            <>· Total exposure today: <span className={monoNumber}>{phpFormat(summary.totalExposurePHP)}</span></>
          )}
          {summary.dailyAccrualPHP > 0 && (
            <> · Growing {phpFormat(summary.dailyAccrualPHP)}/day combined</>
          )}
        </p>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string;
  tone: "destructive" | "warning" | "muted";
  icon?: typeof TrendingUp;
}) {
  const toneClass =
    tone === "destructive"
      ? "text-destructive"
      : tone === "warning"
        ? "text-amber-600 dark:text-amber-400"
        : "text-foreground";
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`text-sm font-semibold ${monoNumber} ${toneClass} mt-0.5 flex items-center gap-1`}>
        {Icon && <Icon className="h-3 w-3" />}
        {value}
      </p>
    </div>
  );
}

function SummaryPills({ summary }: { summary: ReturnType<typeof summarizeChecks> }) {
  const pills = [
    { count: summary.criticalCount, label: "critical", className: "bg-destructive/15 text-destructive" },
    { count: summary.warningCount, label: "warning", className: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
    { count: summary.infoCount, label: "info", className: "bg-blue-500/15 text-blue-700 dark:text-blue-400" },
  ].filter((p) => p.count > 0);
  if (pills.length === 0) return null;
  return (
    <div className="flex items-center gap-1.5">
      {pills.map((p) => (
        <span
          key={p.label}
          className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${p.className}`}
        >
          {p.count} {p.label}
        </span>
      ))}
    </div>
  );
}

function CheckCard({ check }: { check: AdvisorCheck }) {
  const u = check.urgency;
  const hasMoney = u && ((u.taxDuePHP ?? 0) + (u.penaltyPHP ?? 0)) > 0;

  return (
    <div
      className={`rounded-xl border p-4 flex items-start gap-3 ${severityBorder(check.severity)}`}
    >
      <CheckIcon severity={check.severity} />
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-3">
          <p className={`text-sm font-semibold ${severityTitle(check.severity)}`}>
            {check.title}
          </p>
          {/* Inline penalty badge — at-a-glance ₱ for overdue items */}
          {hasMoney && check.severity === "critical" && (
            <div className="text-right shrink-0">
              <div className={`text-sm font-bold text-destructive ${monoNumber}`}>
                {phpFormat((u!.taxDuePHP ?? 0) + (u!.penaltyPHP ?? 0))}
              </div>
              {(u!.dailyAccrualPHP ?? 0) > 0 && (
                <div className="text-[10px] text-muted-foreground">
                  +{phpFormat(u!.dailyAccrualPHP ?? 0)}/day
                </div>
              )}
            </div>
          )}
          {hasMoney && check.severity !== "critical" && (
            <div className={`text-xs ${monoNumber} text-muted-foreground shrink-0`}>
              ~{phpFormat(u!.taxDuePHP ?? 0)} due
            </div>
          )}
        </div>
        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{check.body}</p>
        {check.action && (
          <Link
            href={check.action.href}
            className="inline-flex items-center gap-1 mt-2 text-xs font-medium text-primary hover:underline"
          >
            {check.action.label}
            <ChevronRight className="h-3 w-3" />
          </Link>
        )}
      </div>
    </div>
  );
}

function CheckIcon({ severity }: { severity: CheckSeverity }) {
  const cls = "h-4 w-4 shrink-0 mt-0.5";
  if (severity === "critical") return <XCircle className={`${cls} text-destructive`} />;
  if (severity === "warning") return <AlertTriangle className={`${cls} text-amber-500`} />;
  if (severity === "info") return <Info className={`${cls} text-blue-500`} />;
  return <CheckCircle2 className={`${cls} text-emerald-500`} />;
}

function severityBorder(s: CheckSeverity): string {
  if (s === "critical") return "border-destructive/30 bg-destructive/5";
  if (s === "warning") return "border-amber-400/30 bg-amber-50/60";
  if (s === "info") return "border-blue-300/40 bg-blue-50/40";
  return "border-emerald-300/40 bg-emerald-50/40";
}

function severityTitle(s: CheckSeverity): string {
  if (s === "critical") return "text-destructive";
  if (s === "warning") return "text-amber-700 dark:text-amber-400";
  if (s === "info") return "text-blue-700 dark:text-blue-400";
  return "text-emerald-700 dark:text-emerald-400";
}
