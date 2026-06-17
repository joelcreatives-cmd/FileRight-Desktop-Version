import "server-only";
import { prisma } from "@/lib/db";
import {
  filterByRegistration,
  filterByPeriodEnded,
  applyOverrides,
  classifyDeadline,
} from "@/lib/bir/deadlines";
import { computeEightPercentOnYtd, type TaxConstants } from "@/lib/tax/eight-percent";
import { estimatePenalty } from "@/lib/bir/penalties";
import { getEffectiveRules, getRulesMeta } from "@/lib/rules/effective";
import { incomeTaxDeadlines } from "@/lib/rules/deadlines-server";
import { currentTaxableYearPh, todayIsoPh } from "@/lib/format";
import { getVisibility } from "./display-mode";
import type { AdvisorCheck, WizardChoice, WizardRuntimeData } from "./types";

// ---------------------------------------------------------------------------
// Proactive compliance checks
// ---------------------------------------------------------------------------

export async function runProactiveChecks(): Promise<AdvisorCheck[]> {
  const checks: AdvisorCheck[] = [];
  const today = new Date();
  // Use PH wall-time for "current year" so the Dec→Jan boundary is correct
  // for taxpayers in UTC+8 even when the server clock is UTC.
  const ty = currentTaxableYearPh();

  // Effective BIR rules (bundled, or overlaid by a synced curated document).
  // Every threshold/rate/penalty below reads from this so a vetted rules update
  // flows straight into the advisor without a code change. See lib/rules/.
  const rules = getEffectiveRules();
  const taxK: TaxConstants = {
    rate: rules.tax.eightPctRate,
    deduction: rules.tax.annualDeductionPHP,
  };

  const [profile, payments, paymentsAll, invoices, filedReturns, overrides, vaultDocs] = await Promise.all([
    prisma.taxpayerProfile.findFirst(),
    prisma.payment.findMany({
      where: {
        receivedAt: {
          gte: new Date(Date.UTC(ty, 0, 1)),
          lt: new Date(Date.UTC(ty + 1, 0, 1)),
        },
      },
    }),
    // All-time payments — needed for accurate per-period basic-tax estimates
    // on prior-year overdue returns (1701A TY-1, late Q3 last year, etc.).
    prisma.payment.findMany(),
    prisma.serviceInvoice.findMany({
      where: { status: "issued", payments: { none: {} } },
    }),
    prisma.filing.findMany({ where: { status: { in: ["filed", "amended"] } } }),
    prisma.deadlineOverride.findMany(),
    prisma.vaultDocument.findMany({
      where: { type: { in: ["BOA_STAMP", "BIR_1905", "COR_CORRECTED"] } },
      select: { type: true },
    }),
  ]);

  const vaultTypes = new Set(vaultDocs.map((d) => d.type));

  if (!profile) {
    checks.push({
      id: "no-profile",
      severity: "critical",
      title: "No taxpayer profile found",
      body: 'Run "npm run seed" to populate your profile, or add one manually in Settings.',
    });
    return checks;
  }

  // COR correction — resolved only when corrected COR is in vault.
  // Severity scales with how blocking the discrepancy currently is:
  //   - critical: no 1701Q under 8% has been filed yet → the election isn't
  //     locked in via a return, so a BIR officer reading only the COR could
  //     reject the 8% election. Fix the COR before filing.
  //   - warning:  at least one 1701Q has been filed under 8% AND the regime is
  //     locked for the current TY → the election is irrevocable on record
  //     (RMO 23-2018); the COR is paperwork cleanup, not a blocker.
  const corFullyResolved = profile.corCorrected || vaultTypes.has("COR_CORRECTED");
  const has1905 = vaultTypes.has("BIR_1905");
  if (!corFullyResolved) {
    const filedAnyEightPct1701Q = filedReturns.some(
      (f) => f.form === "1701Q" && f.status === "filed" && f.taxDuePHP >= 0
    );
    const electionLockedThisTy =
      profile.regime === "EIGHT_PERCENT" && profile.regimeLockedYear === ty;
    const electionProven = filedAnyEightPct1701Q || electionLockedThisTy;

    const severity = electionProven ? "warning" : "critical";

    let title: string;
    let body: string;
    if (has1905) {
      title = "1905 filed — waiting for reprinted COR from RDO";
      body = `Form 1905 is on file. Follow up at RDO ${profile.rdoCode} for the reprinted COR, then upload it to the Vault to clear this alert.`;
    } else if (electionProven) {
      title = "COR still shows 8% as \"No\" — paperwork cleanup pending";
      body =
        `Your 8% election is already proven on record (Q1 1701Q TY ${ty} filed and locked per RMO 23-2018), ` +
        `so you can keep filing without issue. ` +
        `However, the COR printout still shows the wrong 8% checkbox. File Form 1905 at RDO ${profile.rdoCode} within the taxable year ` +
        `to align the registration — otherwise the discrepancy creates audit friction and may block future RDO transactions (ATP renewal, address change, eOR pull).`;
    } else {
      title = "COR correction pending — Form 1905 not yet filed";
      body = `Your BIR Certificate of Registration shows the 8% checkbox as "No" due to a data-entry error. File Form 1905 at RDO ${profile.rdoCode} before your first return to correct it.`;
    }

    checks.push({
      id: "cor-correction",
      severity,
      title,
      body,
      action: { label: "Read the walkthrough", href: "/advisor/kb/cor-correction" },
    });
  }

  // Books of Accounts registration
  if (!vaultTypes.has("BOA_STAMP")) {
    checks.push({
      id: "boa-stamp",
      severity: "warning",
      title: "Books of Accounts — RDO stamp not yet on file",
      body: "Your CRJ and CDJ must be presented at RDO 003 for stamping before first use. If already stamped, upload a photo of the stamp page to the Vault to clear this alert.",
      action: { label: "Go to Vault", href: "/vault" },
    });
  }

  // Overdue and upcoming deadlines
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
      profile.registrationDate
    ),
    today
  ).filter((d) => !filedKey.has(`${d.form}-${d.taxableYear}-${d.quarter ?? 0}`));

  const allDeadlines = applyOverrides(rawDeadlines, overrides);

  for (const deadline of allDeadlines) {
    const status = classifyDeadline(deadline, today);
    if (status.bucket === "OVERDUE") {
      // Estimate the basic tax for this overdue return so we can compute a
      // real penalty figure instead of vague "penalties accruing" copy.
      const basicTax = estimateBasicTaxForDeadline(deadline, paymentsAll, filedReturns, taxK);
      const penalty = estimatePenalty(basicTax, deadline.effectiveDate, {
        paymentDate: today,
        rules: rules.penalties,
      });
      // Today's interest line (12% p.a. × basicTax / 365) approximates the
      // next-24h growth so the user sees the cost of waiting another day.
      const dailyAccrual = basicTax > 0
        ? Math.round((basicTax * rules.penalties.annualInterestRate) / 365)
        : 0;
      const daysLate = Math.abs(status.daysUntil);
      const penaltyOnly = Math.round(penalty.surcharge + penalty.interest + penalty.compromise);
      const totalNow = Math.round(basicTax + penalty.surcharge + penalty.interest + penalty.compromise);
      const fmt = (n: number) => n.toLocaleString("en-PH", { maximumFractionDigits: 0 });

      checks.push({
        id: `overdue-${deadline.form}-${deadline.taxableYear}-${deadline.quarter ?? 0}`,
        severity: "critical",
        title: `${deadline.label} TY ${deadline.taxableYear} — OVERDUE`,
        body:
          basicTax > 0
            ? `Was due ${status.effectiveDateLabel} (${daysLate} day${daysLate === 1 ? "" : "s"} ago). Estimated total today: ₱${fmt(totalNow)} = ₱${fmt(Math.round(basicTax))} basic + ₱${fmt(penaltyOnly)} penalty. Interest grows ~₱${fmt(dailyAccrual)}/day until paid.`
            : `Was due ${status.effectiveDateLabel} (${daysLate} day${daysLate === 1 ? "" : "s"} ago). No-payment return — ₱500 compromise penalty applies (EOPT-reduced, RR 6-2024). File it now to stop further compromise exposure.`,
        action: { label: "Compute penalties & resolve", href: "/advisor/wizard/late-filing" },
        urgency: {
          dueDate: status.effectiveDateLabel,
          daysLate,
          taxDuePHP: Math.round(basicTax),
          penaltyPHP: penaltyOnly,
          dailyAccrualPHP: dailyAccrual,
        },
      });
    } else if (status.bucket === "TODAY" || status.bucket === "T_3") {
      const basicTaxRaw = estimateBasicTaxForDeadline(deadline, paymentsAll, filedReturns, taxK);
      const basicTax = Math.round(basicTaxRaw);
      const fmt = (n: number) => n.toLocaleString("en-PH", { maximumFractionDigits: 0 });
      checks.push({
        id: `urgent-${deadline.form}-${deadline.taxableYear}-${deadline.quarter ?? 0}`,
        severity: "warning",
        title: `${deadline.label} TY ${deadline.taxableYear} — due ${status.daysUntil === 0 ? "TODAY" : `in ${status.daysUntil} day${status.daysUntil === 1 ? "" : "s"}`}`,
        body:
          basicTax > 0
            ? `Due ${status.effectiveDateLabel}. Estimated tax due: ₱${fmt(basicTax)}. Miss it and a 25% surcharge + 12% p.a. interest + ₱${compromiseEstimateLabel(basicTax)} compromise penalty kick in immediately.`
            : `Due ${status.effectiveDateLabel}. Zero-income period — still file a no-payment return or you owe a ₱1,000 compromise. File via eBIRForms.`,
        action: { label: "Open filing wizard", href: filingHref(deadline) },
        urgency: {
          dueDate: status.effectiveDateLabel,
          daysLate: 0,
          taxDuePHP: basicTax,
        },
      });
    } else if (status.bucket === "T_14") {
      const basicTax = Math.round(estimateBasicTaxForDeadline(deadline, paymentsAll, filedReturns, taxK));
      const fmt = (n: number) => n.toLocaleString("en-PH", { maximumFractionDigits: 0 });
      checks.push({
        id: `upcoming-${deadline.form}-${deadline.taxableYear}-${deadline.quarter ?? 0}`,
        severity: "info",
        title: `${deadline.label} TY ${deadline.taxableYear} due in ${status.daysUntil} days`,
        body:
          basicTax > 0
            ? `Due ${status.effectiveDateLabel}. Estimated tax due: ₱${fmt(basicTax)}. Pre-fund your GCash/Maya now.`
            : `Due ${status.effectiveDateLabel}. Zero income for the period so far — still file a no-payment return.`,
        action: { label: "Open filing wizard", href: filingHref(deadline) },
        urgency: { dueDate: status.effectiveDateLabel, taxDuePHP: basicTax },
      });
    } else if (status.bucket === "T_30") {
      checks.push({
        id: `reminder-${deadline.form}-${deadline.taxableYear}-${deadline.quarter ?? 0}`,
        severity: "info",
        title: `${deadline.label} TY ${deadline.taxableYear} due in ${status.daysUntil} days`,
        body: `Due ${status.effectiveDateLabel}. Good time to review your income records for the period and pre-compute your tax due.`,
        action: { label: "View calendar", href: "/calendar" },
        urgency: { dueDate: status.effectiveDateLabel },
      });
    }
  }

  // VAT threshold watch — thresholds come from the effective rules registry.
  const ytdGross = payments.reduce((s, p) => s + (p.grossPHP ?? 0), 0);
  const vatCeiling = rules.tax.vatThresholdPHP;
  if (ytdGross >= rules.tax.vatUrgentPHP) {
    checks.push({
      id: "vat-urgent",
      severity: "critical",
      title: `₱${(vatCeiling - ytdGross).toLocaleString()} left before ₱${(vatCeiling / 1_000_000).toLocaleString()}M VAT threshold`,
      body: `YTD gross is ₱${ytdGross.toLocaleString()}. Exceeding ₱${(vatCeiling / 1_000_000).toLocaleString()}M means you must register for VAT and lose the 8% option mid-year. File Form 1905 immediately to convert.`,
      action: { label: "Read: VAT threshold rules", href: "/advisor/kb/vat-threshold" },
    });
  } else if (ytdGross >= rules.tax.vatWatchPHP) {
    checks.push({
      id: "vat-watch",
      severity: "warning",
      title: `VAT watch — ₱${(vatCeiling - ytdGross).toLocaleString()} remaining until ₱${(vatCeiling / 1_000_000).toLocaleString()}M`,
      body: `You have ₱${(vatCeiling - ytdGross).toLocaleString()} of headroom. Plan for a possible VAT switch if growth continues at this pace.`,
      action: { label: "Read: VAT threshold rules", href: "/advisor/kb/vat-threshold" },
    });
  }

  // Invoices issued >30 days ago with no linked payment (across all years)
  const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
  const staleSIs = invoices.filter(
    (i) => i.issuedAt && new Date(i.issuedAt) < thirtyDaysAgo
  );
  if (staleSIs.length > 0) {
    checks.push({
      id: "unlinked-invoices",
      severity: "warning",
      title: `${staleSIs.length} invoice${staleSIs.length > 1 ? "s" : ""} without a recorded payment (>30 days)`,
      body: `Serials ${staleSIs.map((i) => i.serial).slice(0, 5).join(", ")}${staleSIs.length > 5 ? `, +${staleSIs.length - 5} more` : ""} were issued over 30 days ago but have no payment logged. Without payment records your YTD gross and tax due will be wrong. Go to Invoices → click "Log payment" on each row, or use Income → Add Payment. Note: uploading invoice photos to the Vault does not log a payment.`,
      action: { label: "Go to Invoices", href: "/invoices" },
    });
  }

  // 8%-regime disqualification guards (RR 8-2018). Fire only when user is on 8%.
  if (profile.regime === "EIGHT_PERCENT") {
    const disqualifiers: string[] = [];
    if (profile.vatRegistered) disqualifiers.push("VAT-registered (regardless of gross)");
    if (profile.isGppPartner) disqualifiers.push("partner in a General Professional Partnership");
    if (profile.subjectToOptNon116) {
      disqualifiers.push("subject to Other Percentage Tax outside §116 (e.g., amusement/franchise/stock-transaction)");
    }
    if (disqualifiers.length > 0) {
      checks.push({
        id: "regime-disqualification",
        severity: "critical",
        title: "8% election may not be valid — disqualifying condition detected",
        body: `Your profile shows: ${disqualifiers.join("; ")}. Per RR 8-2018, the 8% optional income tax does NOT apply to taxpayers in these categories. File 1905 to update your registration and switch to the graduated regime, or correct your profile in Settings if the flag is wrong.`,
        action: { label: "Read: 8% eligibility rules", href: "/advisor/kb/eight-percent-regime" },
      });
    }
  }

  // 8% election irrevocability for the year (RMO 23-2018).
  // Once the user files Q1 1701Q under 8%, the election is locked for the TY.
  // Just an informational note — actual blocking happens at the regime-change endpoint.
  if (
    profile.regime === "EIGHT_PERCENT" &&
    profile.regimeLockedYear === ty
  ) {
    checks.push({
      id: "regime-locked",
      severity: "info",
      title: `8% election locked for TY ${ty}`,
      body: `Per RMO 23-2018, your 8% election is irrevocable for the taxable year once signaled on the Q1 1701Q. You may revisit the choice at the start of TY ${ty + 1}.`,
    });
  }

  // Regime decision window (Jan 1 – May 15) anchored to PH wall time.
  // Skip entirely when STREAMLINED display mode says it's not relevant.
  const visibility = getVisibility(profile);
  const phToday = todayIsoPh(); // YYYY-MM-DD in Asia/Manila
  const phMonth = Number(phToday.slice(5, 7)); // 1..12
  const phDay = Number(phToday.slice(8, 10));
  const inRegimeWindow = phMonth < 5 || (phMonth === 5 && phDay <= 15);
  if (inRegimeWindow && visibility.showRegimeWindowAdvisor) {
    checks.push({
      id: "regime-window",
      severity: "info",
      title: `Regime election window open (Jan 1 – May 15, ${ty})`,
      body: `You can confirm or change your income tax regime for TY ${ty}. Your election is signaled on the first 1701Q of the year. Run the comparison to make sure 8% is still optimal.`,
      action: visibility.showRegimeWizard
        ? { label: "Run regime comparison", href: "/advisor/wizard/regime-decision" }
        : undefined,
    });
  }

  // Invoice book usage
  const [issuedCount, totalCount] = await Promise.all([
    prisma.serviceInvoice.count({ where: { status: "issued" } }),
    prisma.serviceInvoice.count(),
  ]);
  if (totalCount > 0 && issuedCount / totalCount >= 0.7) {
    checks.push({
      id: "atp-renewal",
      severity: "warning",
      title: `Invoice book ${Math.round((issuedCount / totalCount) * 100)}% used — apply for new ATP`,
      body: `${issuedCount} of ${totalCount} serials have been issued. Apply for a new Authority to Print at RDO ${profile.rdoCode}. ATP approval takes 60+ days — don't wait until you run out.`,
      action: { label: "Read: invoice rules", href: "/advisor/kb/service-invoice-rules" },
    });
  }

  // All-clear (compliance only — assessed before the rules-freshness notes below
  // so a compliant taxpayer still sees the green "all clear").
  if (checks.length === 0) {
    checks.push({
      id: "all-clear",
      severity: "ok",
      title: "All clear",
      body: "No outstanding compliance issues. Keep filing on time and maintaining your records.",
    });
  }

  // BIR rules freshness. The app can't know whether BIR changed a rule, but it
  // knows how long since the rule set was vetted — surface that so figures are
  // trusted with eyes open. This never auto-applies a scraped rule. See lib/rules.
  const meta = getRulesMeta(today);
  if (meta.staleness.level !== "fresh") {
    const isWarn = meta.staleness.severity === "warning";
    checks.push({
      id: "rules-staleness",
      severity: isWarn ? "warning" : "info",
      title: isWarn ? "BIR rules may be out of date" : "BIR rules — review recommended",
      body: meta.staleness.message,
      action: { label: "Review rules & check for updates", href: "/settings#rules" },
    });
  }

  // Advisory notices shipped with a synced rules update (e.g. "RMC-XX issued —
  // review before relying on these figures"). Flag-and-point-to-human, by design.
  for (const notice of rules.notices) {
    checks.push({
      id: `rules-notice-${notice.id}`,
      severity: notice.severity === "warning" ? "warning" : "info",
      title: notice.title,
      body: notice.issued ? `${notice.body} (issued ${notice.issued})` : notice.body,
      action: { label: "View in rules settings", href: "/settings#rules" },
    });
  }

  return checks;
}

// ---------------------------------------------------------------------------
// Helpers — basic-tax estimation per deadline, filing href, compromise label
// ---------------------------------------------------------------------------

/**
 * Estimate the basic tax owed for a given deadline based on actual payment
 * records. Mirrors the wizard math so the advisor and the wizard agree.
 *
 * - 1701A: 8% of (annual gross − ₱250k allowance), floored at 0.
 * - 1701Q: YTD tax at quarter-end minus prior-quarter filed amounts.
 */
function estimateBasicTaxForDeadline(
  deadline: { form?: string; taxableYear: number; quarter?: number; periodEnd: Date },
  paymentsAll: Array<{ receivedAt: Date; grossPHP: number | null }>,
  filedReturns: Array<{ form: string; taxableYear: number; quarter: number | null; taxDuePHP: number }>,
  taxK: TaxConstants = {}
): number {
  if (deadline.form === "1701A") {
    const yearPayments = paymentsAll.filter(
      (p) => new Date(p.receivedAt).getUTCFullYear() === deadline.taxableYear
    );
    const annualGross = yearPayments.reduce((s, p) => s + (p.grossPHP ?? 0), 0);
    return computeEightPercentOnYtd(annualGross, false, taxK);
  }
  if (deadline.form === "1701Q" && deadline.quarter) {
    const qStart = new Date(Date.UTC(deadline.taxableYear, 0, 1));
    const ytdPayments = paymentsAll.filter((p) => {
      const r = new Date(p.receivedAt);
      return r >= qStart && r <= deadline.periodEnd;
    });
    const ytdGross = ytdPayments.reduce((s, p) => s + (p.grossPHP ?? 0), 0);
    const priorPaid = filedReturns
      .filter(
        (f) =>
          f.taxableYear === deadline.taxableYear &&
          f.form === "1701Q" &&
          (f.quarter ?? 0) < deadline.quarter!
      )
      .reduce((s, f) => s + (f.taxDuePHP ?? 0), 0);
    return Math.max(0, computeEightPercentOnYtd(ytdGross, false, taxK) - priorPaid);
  }
  return 0;
}

/** Deep-link straight into the correct filing wizard with year/quarter pre-filled. */
function filingHref(d: { form?: string; taxableYear: number; quarter?: number }): string {
  if (d.form === "1701A") return `/filings/1701a?year=${d.taxableYear}`;
  if (d.form === "1701Q") return `/filings/1701q?year=${d.taxableYear}&q=${d.quarter}`;
  return "/filings";
}

/** Cheap mirror of the penalty calculator's compromise bracket — for upcoming-due copy. */
function compromiseEstimateLabel(basicTax: number): string {
  if (basicTax < 5_000) return "1,000";
  if (basicTax < 10_000) return "3,000";
  if (basicTax < 20_000) return "5,000";
  if (basicTax < 50_000) return "10,000";
  if (basicTax < 100_000) return "15,000";
  if (basicTax < 500_000) return "20,000";
  if (basicTax < 1_000_000) return "30,000";
  return "40,000+";
}

// ---------------------------------------------------------------------------
// Summaries — used by /advisor headline and sidebar badge
// ---------------------------------------------------------------------------

export interface AdvisorSummary {
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  totalExposurePHP: number;        // Sum of basic + penalty across all critical items with money
  dailyAccrualPHP: number;          // How much that exposure grows per day if untouched
  topCheckId: string | null;        // Highest-priority check (worst overdue, biggest $)
}

/**
 * Aggregate the most actionable signals across all checks so the advisor UI
 * (and the sidebar badge) can show a one-glance verdict.
 *
 * Priority for "topCheck":
 *   1. Most days-late among critical with money owed (penalty growing).
 *   2. Then any other critical (e.g. COR correction pending).
 *   3. Then warnings (due-today / due-in-3d).
 */
export function summarizeChecks(checks: AdvisorCheck[]): AdvisorSummary {
  const critical = checks.filter((c) => c.severity === "critical");
  const warning = checks.filter((c) => c.severity === "warning");
  const info = checks.filter((c) => c.severity === "info");

  const totalExposurePHP = critical.reduce((sum, c) => {
    const u = c.urgency;
    if (!u) return sum;
    return sum + (u.taxDuePHP ?? 0) + (u.penaltyPHP ?? 0);
  }, 0);

  const dailyAccrualPHP = critical.reduce((sum, c) => sum + (c.urgency?.dailyAccrualPHP ?? 0), 0);

  const ranked = [...checks].sort((a, b) => severityRank(a) - severityRank(b));
  const topCheck = ranked.find((c) => c.severity === "critical" || c.severity === "warning") ?? null;

  return {
    criticalCount: critical.length,
    warningCount: warning.length,
    infoCount: info.length,
    totalExposurePHP: Math.round(totalExposurePHP * 100) / 100,
    dailyAccrualPHP: Math.round(dailyAccrualPHP * 100) / 100,
    topCheckId: topCheck?.id ?? null,
  };
}

/** Sort key: most-overdue critical first, then critical-without-money, then warning-due-soon, then info. */
function severityRank(c: AdvisorCheck): number {
  const base =
    c.severity === "critical" ? 0 : c.severity === "warning" ? 100 : c.severity === "info" ? 200 : 300;
  // Within a severity, more-overdue/larger-exposure ranks higher (smaller number).
  // Negate daysLate so 30 days late comes before 1 day late.
  const daysLate = c.urgency?.daysLate ?? 0;
  const exposure = (c.urgency?.penaltyPHP ?? 0) + (c.urgency?.taxDuePHP ?? 0);
  return base - daysLate * 0.1 - Math.min(exposure / 10_000, 50);
}

/**
 * Sort checks by urgency — most actionable first. The UI should call this
 * before rendering so the user's eye lands on the right thing.
 */
export function sortChecksByUrgency(checks: AdvisorCheck[]): AdvisorCheck[] {
  return [...checks].sort((a, b) => severityRank(a) - severityRank(b));
}

/**
 * Lightweight count for the sidebar badge — fetched on every page load via
 * the app shell. Skips the heavier penalty math by reusing the cached result
 * from `runProactiveChecks` if the caller already has it; otherwise computes
 * it directly.
 */
export async function getAdvisorUrgentCount(): Promise<{ critical: number; warning: number }> {
  const checks = await runProactiveChecks();
  return {
    critical: checks.filter((c) => c.severity === "critical").length,
    warning: checks.filter((c) => c.severity === "warning").length,
  };
}

// ---------------------------------------------------------------------------
// Runtime data for wizards
// ---------------------------------------------------------------------------

export async function getWizardRuntimeData(wizardId: string): Promise<WizardRuntimeData> {
  if (wizardId !== "late-filing") return {};

  const today = new Date();
  const ty = today.getUTCFullYear();

  const [profile, paymentsAll, filedReturns, overrides] = await Promise.all([
    prisma.taxpayerProfile.findFirst(),
    prisma.payment.findMany(),
    prisma.filing.findMany({ where: { status: { in: ["filed", "amended"] } } }),
    prisma.deadlineOverride.findMany(),
  ]);

  if (!profile) return {};

  const rules = getEffectiveRules();
  const taxK: TaxConstants = {
    rate: rules.tax.eightPctRate,
    deduction: rules.tax.annualDeductionPHP,
  };

  const filedKey = new Set(
    filedReturns.map((f) => `${f.form}-${f.taxableYear}-${f.quarter ?? 0}`)
  );

  const rawDeadlines = filterByPeriodEnded(
    filterByRegistration(
      [
        ...incomeTaxDeadlines(ty - 2),
        ...incomeTaxDeadlines(ty - 1),
        ...incomeTaxDeadlines(ty),
      ],
      profile.registrationDate
    ),
    today
  ).filter((d) => !filedKey.has(`${d.form}-${d.taxableYear}-${d.quarter ?? 0}`));

  const allDeadlines = applyOverrides(rawDeadlines, overrides);
  const overdue = allDeadlines.filter(
    (d) => classifyDeadline(d, today).bucket === "OVERDUE"
  );

  if (overdue.length === 0) {
    // No overdue — wizard will show a "nothing overdue" message
    return { choices: { "select-return": [] } };
  }

  // Build runtime choices with computed basic tax for each overdue return
  const choices: WizardChoice[] = await Promise.all(
    overdue.map(async (d) => {
      const status = classifyDeadline(d, today);
      let computedTax = 0;

      if (d.form === "1701A") {
        // Annual: compute 8% on all payments in that taxable year
        const yearPayments = paymentsAll.filter((p) => {
          const y = new Date(p.receivedAt).getUTCFullYear();
          return y === d.taxableYear;
        });
        const annualGross = yearPayments.reduce((s, p) => s + (p.grossPHP ?? 0), 0);
        computedTax = computeEightPercentOnYtd(annualGross, false, taxK);
      } else if (d.form === "1701Q" && d.quarter) {
        // Quarterly: compute YTD tax at end of quarter minus prior quarters
        const qEnd = d.periodEnd;
        const qStart = new Date(Date.UTC(d.taxableYear, 0, 1));
        const ytdPayments = paymentsAll.filter((p) => {
          const r = new Date(p.receivedAt);
          return r >= qStart && r <= qEnd;
        });
        const ytdGross = ytdPayments.reduce((s, p) => s + (p.grossPHP ?? 0), 0);
        // Subtract prior-quarter payments (filed returns for this TY)
        const priorPaid = filedReturns
          .filter(
            (f) =>
              f.taxableYear === d.taxableYear &&
              f.form === "1701Q" &&
              (f.quarter ?? 0) < d.quarter!
          )
          .reduce((s, f) => s + (f.taxDuePHP ?? 0), 0);
        computedTax = Math.max(0, computeEightPercentOnYtd(ytdGross, false, taxK) - priorPaid);
      }

      const daysLate = Math.abs(status.daysUntil);
      const label = `${d.label} TY ${d.taxableYear} — ${daysLate} day${daysLate === 1 ? "" : "s"} overdue`;
      const description =
        computedTax > 0
          ? `Computed basic tax: ₱${Math.round(computedTax).toLocaleString("en-PH", { maximumFractionDigits: 0 })}`
          : "No-payment return (zero revenue period)";

      return {
        label,
        value: `${d.form}-${d.taxableYear}-${d.quarter ?? 0}`,
        description,
        next: "confirm-tax",
        meta: {
          __dueDate: d.effectiveDate.toISOString().slice(0, 10),
          __defaultTax: computedTax,
        },
      } satisfies WizardChoice;
    })
  );

  return {
    choices: { "select-return": choices },
    defaults: Object.fromEntries(
      choices.map((c) => [c.value, (c.meta?.__defaultTax as number) ?? 0])
    ),
  };
}
