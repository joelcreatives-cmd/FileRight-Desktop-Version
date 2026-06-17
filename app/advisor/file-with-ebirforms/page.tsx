/**
 * /advisor/file-with-ebirforms — record-aware step-by-step filing guide.
 *
 * Picks the most urgent filing target from the user's actual data (overdue
 * first, then due-today, then upcoming) and renders the full eBIRForms
 * workflow with their real numbers pre-filled. Covers:
 *   1. First-time setup (download, install, enroll, profile)
 *   2. Form selection
 *   3. Field-by-field with the user's values
 *   4. Validate → Final Copy → Submit
 *   5. TRRC email handling
 *   6. Payment via GCash / Maya / LandBank LinkBiz / UnionBank
 *   7. Recording the filing back in the app
 *   8. Common errors and how to recover
 */

import Link from "next/link";
import { prisma } from "@/lib/db";
import {
  filterByRegistration,
  applyOverrides,
  classifyDeadline,
} from "@/lib/bir/deadlines";
import { incomeTaxDeadlines } from "@/lib/rules/deadlines-server";
import {
  computeEightPercentOnYtd,
  ANNUAL_DEDUCTION_PHP,
} from "@/lib/tax/eight-percent";
import { bucketCwtByQuarter } from "@/lib/tax/cwt-buckets";
import { estimatePenalty } from "@/lib/bir/penalties";
import {
  phpFormat,
  dateLong,
  monoNumber,
  currentTaxableYearPh,
} from "@/lib/format";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  Globe,
  Info,
  ListChecks,
  Mail,
  ShieldCheck,
  Smartphone,
  Wallet,
  Wand2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CopyableField } from "./copyable-field";

export const dynamic = "force-dynamic";

interface TargetFiling {
  form: "1701Q" | "1701A";
  year: number;
  quarter?: 1 | 2 | 3;
  dueDate: Date;
  daysUntil: number;
  status: "OVERDUE" | "DUE_SOON" | "UPCOMING";
  ytdGross: number;
  thisQGross: number;
  prevQGross: number;
  prevQTaxPaid: number;
  taxableBase: number;
  ytdTaxDue: number;
  ytdCwt: number;
  mixedIncome: boolean;
  taxPayable: number;
  q1Paid: number;
  q2Paid: number;
  q3Paid: number;
  overpayment: number;
  penaltyTotal?: number;
}

async function pickTargetFiling(): Promise<{ target: TargetFiling | null; profile: Awaited<ReturnType<typeof prisma.taxpayerProfile.findFirst>> }> {
  const today = new Date();
  const ty = currentTaxableYearPh();

  const [profile, allPayments, filedReturns, overrides, allCerts] = await Promise.all([
    prisma.taxpayerProfile.findFirst(),
    prisma.payment.findMany({ orderBy: { receivedAt: "asc" } }),
    prisma.filing.findMany({ where: { status: { in: ["filed", "amended"] } } }),
    prisma.deadlineOverride.findMany(),
    prisma.withholdingCertificate.findMany(),
  ]);

  if (!profile) return { target: null, profile: null };

  // Build the candidate deadline list (this year + last year + next year, registered-and-unfiled)
  const filedKey = new Set(
    filedReturns.map((f) => `${f.form}-${f.taxableYear}-${f.quarter ?? 0}`)
  );
  const candidates = applyOverrides(
    filterByRegistration(
      [
        ...incomeTaxDeadlines(ty - 1),
        ...incomeTaxDeadlines(ty),
        ...incomeTaxDeadlines(ty + 1),
      ],
      profile.registrationDate
    ),
    overrides
  ).filter((d) => !filedKey.has(`${d.form}-${d.taxableYear}-${d.quarter ?? 0}`));

  if (candidates.length === 0) return { target: null, profile };

  // Rank: most-overdue first, then closest due date
  const ranked = candidates
    .map((d) => ({ d, c: classifyDeadline(d, today) }))
    .sort((a, b) => a.c.daysUntil - b.c.daysUntil);

  const chosen = ranked[0];
  const form = chosen.d.form ?? "1701Q";
  const year = chosen.d.taxableYear;
  const quarter = chosen.d.quarter as 1 | 2 | 3 | undefined;
  const daysUntil = chosen.c.daysUntil;
  const status: TargetFiling["status"] =
    daysUntil < 0 ? "OVERDUE" : daysUntil <= 7 ? "DUE_SOON" : "UPCOMING";

  // Bucket payments by quarter for this taxable year
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year + 1, 0, 1));
  const yearPayments = allPayments.filter(
    (p) => p.receivedAt >= yearStart && p.receivedAt < yearEnd
  );

  const qGross = [0, 0, 0, 0];
  for (const p of yearPayments) {
    const m = p.receivedAt.getUTCMonth();
    const qi = m <= 2 ? 0 : m <= 5 ? 1 : m <= 8 ? 2 : 3;
    qGross[qi] += p.grossPHP;
  }

  // Prior 1701Q payments for this year (for 1701A reconciliation, and for Q2/Q3 deltas)
  const priorFilings = filedReturns.filter(
    (f) => f.form === "1701Q" && f.taxableYear === year
  );
  const q1Paid = priorFilings.find((f) => f.quarter === 1)?.taxDuePHP ?? 0;
  const q2Paid = priorFilings.find((f) => f.quarter === 2)?.taxDuePHP ?? 0;
  const q3Paid = priorFilings.find((f) => f.quarter === 3)?.taxDuePHP ?? 0;

  const mixedIncome = profile.mixedIncomeEarner;

  // Bucket CWT into quarters with prorata split for multi-quarter certificates.
  // Include any cert whose period overlaps the taxable year.
  const yearCerts = allCerts.filter(
    (c) => c.periodFrom < yearEnd && c.periodTo >= yearStart
  );
  const cwtByQ = bucketCwtByQuarter(yearCerts, year);

  let thisQGross = 0;
  let prevQGross = 0;
  let prevQTaxPaid = 0;
  let ytdGross = 0;
  let taxableBase = 0;
  let ytdTaxDue = 0;
  let ytdCwt = 0;
  let taxPayable = 0;
  let overpayment = 0;

  if (form === "1701Q" && quarter) {
    thisQGross = qGross[quarter - 1];
    prevQGross = qGross.slice(0, quarter - 1).reduce((s, v) => s + v, 0);
    ytdGross = prevQGross + thisQGross;
    ytdCwt = cwtByQ.slice(0, quarter).reduce((s, v) => s + v, 0);
    ytdTaxDue = computeEightPercentOnYtd(ytdGross, mixedIncome);
    const priorQFiled = q1Paid + q2Paid + q3Paid; // already filed prior 1701Qs
    taxPayable = Math.max(0, Math.round((ytdTaxDue - ytdCwt - priorQFiled) * 100) / 100);
    prevQTaxPaid = Math.round(priorQFiled * 100) / 100;
    taxableBase = mixedIncome ? ytdGross : Math.max(0, ytdGross - ANNUAL_DEDUCTION_PHP);
  } else if (form === "1701A") {
    ytdGross = qGross.reduce((s, v) => s + v, 0);
    ytdCwt = cwtByQ.reduce((s, v) => s + v, 0);
    taxableBase = mixedIncome ? ytdGross : Math.max(0, ytdGross - ANNUAL_DEDUCTION_PHP);
    ytdTaxDue = computeEightPercentOnYtd(ytdGross, mixedIncome);
    const totalCredits = q1Paid + q2Paid + q3Paid + ytdCwt;
    taxPayable = Math.max(0, Math.round((ytdTaxDue - totalCredits) * 100) / 100);
    overpayment = Math.max(0, Math.round((totalCredits - ytdTaxDue) * 100) / 100);
  }

  let penaltyTotal: number | undefined;
  if (status === "OVERDUE") {
    const p = estimatePenalty(taxPayable, chosen.d.effectiveDate, {
      paymentDate: today,
      isMicroSmall: !profile.vatRegistered,
    });
    penaltyTotal = Math.round(p.totalDue * 100) / 100;
  }

  return {
    profile,
    target: {
      form: form as "1701Q" | "1701A",
      year,
      quarter,
      dueDate: chosen.d.effectiveDate,
      daysUntil,
      status,
      ytdGross,
      thisQGross,
      prevQGross,
      prevQTaxPaid,
      taxableBase,
      ytdTaxDue,
      ytdCwt,
      mixedIncome,
      taxPayable,
      q1Paid,
      q2Paid,
      q3Paid,
      overpayment,
      penaltyTotal,
    },
  };
}

export default async function FileWithEbirFormsGuide() {
  const { target, profile } = await pickTargetFiling();

  return (
    <div className="space-y-10 max-w-4xl mx-auto">
      <Header target={target} />

      {target ? (
        <>
          <ContextStrip target={target} />

          <Section
            num={1}
            id="setup"
            icon={Download}
            title="One-time setup — install eBIRForms and enroll"
            help="Skip ahead to step 2 if you've already done this."
          >
            <SetupSteps />
          </Section>

          <Section num={2} id="open" icon={FileCheck2} title={`Open eBIRForms and select ${target.form}`}>
            <OpenForm target={target} />
          </Section>

          <Section
            num={3}
            id="fill"
            icon={Wand2}
            title={`Fill ${target.form} with your records`}
            help="Click any value below to copy it. Paste into eBIRForms."
          >
            {target.form === "1701Q" ? (
              <Fill1701Q target={target} profile={profile} />
            ) : (
              <Fill1701A target={target} profile={profile} />
            )}
          </Section>

          <Section num={4} id="validate" icon={ShieldCheck} title="Validate, Save Final Copy, Submit">
            <ValidateSubmit />
          </Section>

          <Section num={5} id="trrc" icon={Mail} title="Find and save the TRRC email">
            <TrrcGuide />
          </Section>

          {target.taxPayable > 0 && (
            <Section num={6} id="pay" icon={Wallet} title={`Pay ${phpFormat(target.taxPayable + (target.penaltyTotal ?? 0) - (target.status === "OVERDUE" ? target.taxPayable : 0))} via GCash, Maya, or LandBank`}>
              <PayGuide target={target} />
            </Section>
          )}

          <Section num={target.taxPayable > 0 ? 7 : 6} id="record" icon={ListChecks} title="Record the filing back in the app">
            <RecordGuide target={target} />
          </Section>

          <Section num={target.taxPayable > 0 ? 8 : 7} id="errors" icon={AlertTriangle} title="Common errors and how to recover">
            <ErrorsGuide />
          </Section>
        </>
      ) : (
        <Card>
          <CardContent className="py-12 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto mb-3" />
            <p className="font-semibold">No filings are due right now</p>
            <p className="text-xs text-muted-foreground mt-1">
              You&apos;re fully up to date. This guide will activate when your next 1701Q or 1701A approaches.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Header / context
// ─────────────────────────────────────────────────────────────────────────────

function Header({ target }: { target: TargetFiling | null }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Link href="/advisor" className="hover:text-foreground transition-colors">
          Advisor
        </Link>
        <span>›</span>
        <span className="text-foreground">File with eBIRForms</span>
      </div>
      <h1 className="text-3xl font-semibold tracking-tight">
        How to file with eBIRForms
      </h1>
      <p className="text-sm text-muted-foreground">
        {target
          ? `Step-by-step guide tailored to your ${target.form} ${target.form === "1701Q" ? `Q${target.quarter} ` : ""}TY ${target.year} return — your actual numbers, the exact buttons to click.`
          : "Step-by-step guide for filing your BIR returns via the offline eBIRForms package."}
      </p>
    </div>
  );
}

function ContextStrip({ target }: { target: TargetFiling }) {
  const statusTone =
    target.status === "OVERDUE"
      ? "border-destructive/40 bg-destructive/5"
      : target.status === "DUE_SOON"
        ? "border-amber-400/40 bg-amber-50 dark:bg-amber-950/20"
        : "border-border bg-card";

  return (
    <div className={`rounded-2xl border p-5 ${statusTone}`}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat
          label="Filing target"
          value={`${target.form}${target.quarter ? ` Q${target.quarter}` : ""}`}
          sub={`TY ${target.year}`}
        />
        <Stat
          label="Due date"
          value={dateLong(target.dueDate)}
          sub={
            target.status === "OVERDUE"
              ? `${Math.abs(target.daysUntil)} day${Math.abs(target.daysUntil) === 1 ? "" : "s"} overdue`
              : target.daysUntil === 0
                ? "Today"
                : `in ${target.daysUntil} day${target.daysUntil === 1 ? "" : "s"}`
          }
          tone={target.status === "OVERDUE" ? "destructive" : target.status === "DUE_SOON" ? "amber" : "default"}
        />
        <Stat
          label={target.overpayment > 0 ? "Overpayment (carry forward)" : "Tax payable"}
          value={phpFormat(target.overpayment > 0 ? target.overpayment : target.taxPayable)}
          sub={target.overpayment > 0 ? "from prior Q1–Q3" : target.taxPayable === 0 ? "No-payment return" : "before penalties"}
        />
        <Stat
          label={target.status === "OVERDUE" ? "Total today (with penalty)" : "YTD gross"}
          value={
            target.status === "OVERDUE" && target.penaltyTotal != null
              ? phpFormat(target.penaltyTotal)
              : phpFormat(target.ytdGross)
          }
          sub={target.status === "OVERDUE" ? "incl. surcharge + interest + compromise" : "income recorded so far"}
          tone={target.status === "OVERDUE" ? "destructive" : "default"}
        />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  tone = "default",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "destructive" | "amber";
}) {
  const valueColor =
    tone === "destructive"
      ? "text-destructive"
      : tone === "amber"
        ? "text-amber-700 dark:text-amber-400"
        : "text-foreground";
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`text-base font-semibold ${monoNumber} ${valueColor} mt-0.5`}>{value}</p>
      {sub && <p className="text-[11px] text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Section shell
// ─────────────────────────────────────────────────────────────────────────────

function Section({
  num,
  id,
  icon: Icon,
  title,
  help,
  children,
}: {
  num: number;
  id: string;
  icon: typeof Wand2;
  title: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="space-y-4 scroll-mt-20">
      <div className="flex items-start gap-3">
        <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
          <Icon className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold tracking-tight">
            <span className="text-muted-foreground mr-2">Step {num}.</span>
            {title}
          </h2>
          {help && <p className="text-xs text-muted-foreground mt-0.5">{help}</p>}
        </div>
      </div>
      <div className="pl-11 space-y-3">{children}</div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 1 — Install + enroll
// ─────────────────────────────────────────────────────────────────────────────

function SetupSteps() {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Install the Offline eBIRForms Package</CardTitle>
          <CardDescription className="text-xs">
            Windows-only. Requires .NET Framework 4.5+. Mac/Linux users — run it via a Windows VM or use a friend&apos;s PC.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <Bullet>
            Go to{" "}
            <a
              href="https://www.bir.gov.ph/index.php/eservices/ebirforms.html"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline inline-flex items-center gap-1"
            >
              bir.gov.ph/eservices/ebirforms
              <ExternalLink className="h-3 w-3" />
            </a>{" "}
            and download the latest <strong>Offline eBIRForms Package</strong> (v7.x as of 2026).
          </Bullet>
          <Bullet>Unzip and run the installer as Administrator. Default install path is fine.</Bullet>
          <Bullet>
            Launch <em>eBIRForms</em> from Start Menu. If Windows SmartScreen warns, click{" "}
            <em>More info → Run anyway</em>.
          </Bullet>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Enroll your online filer account (one-time)</CardTitle>
          <CardDescription className="text-xs">
            You need an enrolled account before BIR will accept your submission — your TRRC email gets sent to the address you register here.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <Bullet>
            Open{" "}
            <a
              href="https://efps.bir.gov.ph/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline inline-flex items-center gap-1"
            >
              efps.bir.gov.ph
              <ExternalLink className="h-3 w-3" />
            </a>{" "}
            and click <em>Enroll to eBIRForms</em>.
          </Bullet>
          <Bullet>Fill in your TIN, branch code (00000 for individuals), name, email, and create a password.</Bullet>
          <Bullet>
            BIR sends a confirmation email — click the link. Activation usually finishes within minutes; sometimes a few hours.
          </Bullet>
          <Callout type="info">
            Use an email you check daily. Every filing returns a Tax Return Receipt Confirmation (TRRC) to this address — it&apos;s your only proof of submission.
          </Callout>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Fill in your offline profile (one-time)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <Bullet>In the eBIRForms app, the very first screen asks for TIN, RDO Code, Line of Business, name, address, ZIP, phone, email.</Bullet>
          <Bullet>Type carefully — these auto-fill into every form. Mistakes here mean correcting on every return.</Bullet>
          <Bullet>Save. The next time you open eBIRForms, the profile is remembered.</Bullet>
        </CardContent>
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 2 — Open & select form
// ─────────────────────────────────────────────────────────────────────────────

function OpenForm({ target }: { target: TargetFiling }) {
  const formLabel = target.form === "1701Q" ? "BIR Form 1701Q (2018 ENCS)" : "BIR Form 1701A (2018 ENCS)";
  return (
    <Card>
      <CardContent className="space-y-2 text-sm pt-5">
        <Bullet>Open the eBIRForms desktop app — your profile loads automatically.</Bullet>
        <Bullet>
          In the <em>List of BIR Forms</em> dropdown, scroll to and select:{" "}
          <strong>{formLabel}</strong>.
        </Bullet>
        <Bullet>
          Click <em>Fill-Up</em>. A blank form opens in a new window.
        </Bullet>
        <Callout type="tip">
          {target.form === "1701Q"
            ? `1701Q is for the first three quarters only. Q4 is not filed as a 1701Q — the annual 1701A covers it (due April 15 of the following year).`
            : `1701A is the short annual return for purely-self-employed filers on 8% or OSD. If you have any compensation income, use 1701 (long form) instead — but that doesn't apply to you.`}
        </Callout>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 3 — Fill the form (record-aware)
// ─────────────────────────────────────────────────────────────────────────────

function Fill1701Q({
  target,
  profile,
}: {
  target: TargetFiling;
  profile: Awaited<ReturnType<typeof prisma.taxpayerProfile.findFirst>>;
}) {
  return (
    <div className="space-y-4">
      <Subsection title="Part I — Background Information">
        <CopyableField label="Item 1 — For the Year" value={String(target.year)} />
        <CopyableField label="Item 2 — Quarter" value={String(target.quarter)} />
        <CopyableField label="Item 3 — Amended Return?" value="No" hint="Select No unless you're correcting a previously filed return." />
        <CopyableField label="Item 4 — Short Period?" value="No" />
        <CopyableField label="Item 5 — Alphanumeric Tax Code (ATC)" value="II 012" hint='"II 012" = Business Income — 8% IT Rate. Use this exact code.' />
        <CopyableField label="Item 6 — TIN" value={profile?.tin ?? "—"} />
        <CopyableField label="Item 7 — RDO Code" value={profile?.rdoCode ?? "003"} />
        <CopyableField label="Item 8 — Taxpayer's Name" value={profile?.fullName ?? "—"} />
        <CopyableField label="Item 9 — Registered Address" value={profile?.registeredAddress ?? ""} />
      </Subsection>

      <Subsection title="Part II — Total Tax Payable">
        <Callout type="warning">
          Before filling Part II, tick the box for <strong>Method of Deduction = 8% in lieu of Graduated Rates &amp; Percentage Tax</strong> (Item 14). This is the annual re-election.
        </Callout>
        <CopyableField label="Item 14 — Method of Deduction" value="8% in lieu of Graduated IT & PT" />
        <CopyableField label="Item 36 — Sales/Revenues this Quarter" value={target.thisQGross.toFixed(0)} display={phpFormat(target.thisQGross)} highlight />
        <CopyableField label="Item 37 — Less: Sales Returns / Discounts" value="0" hint="Leave 0 unless you issued credit notes — rare for services." />
        <CopyableField label="Item 38 — Net Sales/Revenues" value={target.thisQGross.toFixed(0)} display={phpFormat(target.thisQGross)} />
        <CopyableField label="Item 47 — Taxable Income this Quarter" value={target.thisQGross.toFixed(0)} display={phpFormat(target.thisQGross)} />
        <CopyableField
          label="Item 48 — Taxable Income previous quarter(s)"
          value={target.prevQGross.toFixed(0)}
          display={phpFormat(target.prevQGross)}
          hint={target.quarter === 1 ? "Q1 — enter 0." : `Sum of Q1${target.quarter && target.quarter > 2 ? "–Q" + (target.quarter - 1) : ""} gross.`}
        />
        <CopyableField label="Item 49 — Total Taxable Income to Date" value={target.ytdGross.toFixed(0)} display={phpFormat(target.ytdGross)} />
        <CopyableField label="Item 50 — Tax Rate" value="8%" hint="Auto-filled when you tick the 8% box in Item 14." />
        <CopyableField label="Item 51 — Income Tax (before deduction)" value={(target.ytdGross * 0.08).toFixed(0)} display={phpFormat(target.ytdGross * 0.08)} />
        <CopyableField
          label="Item 52 — Less: ₱250,000 Allowance"
          value={target.mixedIncome ? "0" : "250000"}
          display={phpFormat(target.mixedIncome ? 0 : 250_000)}
          hint={
            target.mixedIncome
              ? "Enter ₱0 — mixed-income earners get no ₱250k allowance under 8% (RR 8-2018)."
              : "Fixed deduction — same value every quarter."
          }
        />
        <CopyableField label="Item 53 — Tax Due" value={target.ytdTaxDue.toFixed(0)} display={phpFormat(target.ytdTaxDue)} />
        {target.ytdCwt > 0 && (
          <CopyableField
            label="Less: Creditable Withholding Tax (2307s YTD — attach SAWT)"
            value={target.ytdCwt.toFixed(0)}
            display={phpFormat(target.ytdCwt)}
            hint="Sum of 2307s received YTD. Submit SAWT (Summary Alphalist) as attachment."
          />
        )}
        <CopyableField
          label="Item 54 — Less: Tax credits / payments prior quarters"
          value={target.prevQTaxPaid.toFixed(0)}
          display={phpFormat(target.prevQTaxPaid)}
          hint={target.quarter === 1 ? "Q1 — enter 0." : "Sum of taxes paid on prior 1701Qs for the year."}
        />
        <CopyableField
          label="Item 56 — Tax Payable / (Overpayment)"
          value={target.taxPayable.toFixed(0)}
          display={phpFormat(target.taxPayable)}
          highlight
        />
      </Subsection>

      {target.taxPayable === 0 && (
        <Callout type="info">
          Your computed tax is ₱0 — this is a <strong>no-payment return</strong>. Submit it anyway. Skipping a no-payment 1701Q triggers a ₱500 compromise penalty (EOPT-reduced for Micro taxpayers, RR 6-2024).
        </Callout>
      )}
    </div>
  );
}

function Fill1701A({
  target,
  profile,
}: {
  target: TargetFiling;
  profile: Awaited<ReturnType<typeof prisma.taxpayerProfile.findFirst>>;
}) {
  return (
    <div className="space-y-4">
      <Subsection title="Part I — Background Information">
        <CopyableField label="Item 1 — For the Year" value={String(target.year)} />
        <CopyableField label="Item 2 — Amended Return?" value="No" />
        <CopyableField label="Item 3 — Short Period?" value="No" />
        <CopyableField label="Item 4 — Alphanumeric Tax Code (ATC)" value="II 017" hint='"II 017" = Income from Business/Profession — 8% IT Rate.' />
        <CopyableField label="Item 6 — TIN" value={profile?.tin ?? "—"} />
        <CopyableField label="Item 7 — RDO Code" value={profile?.rdoCode ?? "003"} />
        <CopyableField label="Item 8 — Taxpayer's Name" value={profile?.fullName ?? "—"} />
        <CopyableField label="Item 9 — Registered Address" value={profile?.registeredAddress ?? ""} />
        <CopyableField label="Item 16 — Method of Deduction" value="8% in lieu of Graduated IT & PT" />
        <CopyableField label="Item 17 — Taxpayer Type" value="Professional — In General" hint="Match exactly what's on your COR." />
      </Subsection>

      <Subsection title="Part IV — 8% IT Rate Computation (Schedule)">
        <CopyableField label="Item 47 — Sales/Revenues/Receipts (annual)" value={target.ytdGross.toFixed(0)} display={phpFormat(target.ytdGross)} highlight />
        <CopyableField label="Item 48 — Less: Sales Returns/Discounts" value="0" />
        <CopyableField label="Item 49 — Net Sales/Revenues" value={target.ytdGross.toFixed(0)} display={phpFormat(target.ytdGross)} />
        <CopyableField label="Item 50 — Taxable Income" value={target.ytdGross.toFixed(0)} display={phpFormat(target.ytdGross)} />
        <CopyableField
          label="Item 51 — Less: ₱250,000 Allowance"
          value={target.mixedIncome ? "0" : "250000"}
          display={phpFormat(target.mixedIncome ? 0 : 250_000)}
          hint={target.mixedIncome ? "Enter ₱0 — N/A for mixed-income earners (RR 8-2018)." : undefined}
        />
        <CopyableField label="Item 52 — Net Taxable Income" value={target.taxableBase.toFixed(0)} display={phpFormat(target.taxableBase)} />
        <CopyableField label="Item 53 — Tax Rate" value="8%" />
        <CopyableField label="Item 54 — Tax Due (52 × 8%)" value={target.ytdTaxDue.toFixed(0)} display={phpFormat(target.ytdTaxDue)} highlight />
      </Subsection>

      <Subsection title="Part II — Tax Payable Reconciliation">
        <CopyableField
          label="Item 27 — Tax Paid in Return previously filed (Q1+Q2+Q3)"
          value={(target.q1Paid + target.q2Paid + target.q3Paid).toFixed(0)}
          display={phpFormat(target.q1Paid + target.q2Paid + target.q3Paid)}
          hint={`Q1 ${phpFormat(target.q1Paid)} + Q2 ${phpFormat(target.q2Paid)} + Q3 ${phpFormat(target.q3Paid)}`}
        />
        {target.ytdCwt > 0 && (
          <CopyableField
            label="Item 28 — Creditable Tax Withheld for the 4th Quarter (2307s)"
            value={target.ytdCwt.toFixed(0)}
            display={phpFormat(target.ytdCwt)}
            hint="Sum of all 2307 certificates received during the taxable year. Attach SAWT (Summary Alphalist)."
          />
        )}
        <CopyableField
          label={target.overpayment > 0 ? "Item 30 — Overpayment" : "Item 30 — Tax Payable"}
          value={(target.overpayment > 0 ? target.overpayment : target.taxPayable).toFixed(0)}
          display={phpFormat(target.overpayment > 0 ? target.overpayment : target.taxPayable)}
          highlight
        />
      </Subsection>

      {target.overpayment > 0 && (
        <Callout type="info">
          Your Q1–Q3 quarterly payments add up to more than the annual tax. In Item 31, tick{" "}
          <strong>To be carried over as tax credit for next year</strong> (not refund — refunds trigger
          a full BIR audit and rarely make sense for freelancer-scale amounts).
        </Callout>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 4 — Validate / Save / Submit
// ─────────────────────────────────────────────────────────────────────────────

function ValidateSubmit() {
  return (
    <div className="space-y-3">
      <Card>
        <CardContent className="space-y-2 text-sm pt-5">
          <NumberedStep n={1}>
            Click <strong>Validate</strong> at the top of the form. eBIRForms checks for blank required
            fields and arithmetic mismatches. Fix anything red, then re-validate.
          </NumberedStep>
          <NumberedStep n={2}>
            Click <strong>Save</strong>. A local copy is saved under{" "}
            <code className="text-[11px] bg-muted px-1 py-0.5 rounded">C:\eBIRForms\IAF_RDO_Copy</code>{" "}
            — keep this PDF for your records. Upload it to the Vault later.
          </NumberedStep>
          <NumberedStep n={3}>
            Click <strong>Final Copy</strong>. eBIRForms locks in the final values — you cannot edit
            after this.
          </NumberedStep>
          <NumberedStep n={4}>
            Click <strong>Submit</strong>. The app sends the return to BIR&apos;s server. You&apos;ll see a
            success dialog with a reference number. Screenshot it just in case.
          </NumberedStep>
        </CardContent>
      </Card>
      <Callout type="warning">
        If <em>Submit</em> fails with &quot;Cannot connect to BIR server&quot;, try again at off-peak hours (early
        morning or late evening). BIR&apos;s servers slow down on deadline day. The deadline is met as long
        as eBIRForms timestamps your submission attempt before midnight — keep the screenshot.
      </Callout>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 5 — TRRC
// ─────────────────────────────────────────────────────────────────────────────

function TrrcGuide() {
  return (
    <div className="space-y-3">
      <Card>
        <CardContent className="space-y-2 text-sm pt-5">
          <Bullet>
            Within ~15 minutes of submission, BIR emails you a <strong>Tax Return Receipt Confirmation
            (TRRC)</strong> from{" "}
            <code className="text-[11px] bg-muted px-1 py-0.5 rounded">ebirforms@bir.gov.ph</code>.
          </Bullet>
          <Bullet>The email contains a confirmation number — this is your legal proof of filing.</Bullet>
          <Bullet>
            Save the email <em>as PDF</em> (in Gmail: ⋮ menu → Print → Save as PDF). Upload to the Vault
            under type <strong>FILING_RECEIPT</strong>.
          </Bullet>
          <Bullet>
            BIR requires you to keep TRRCs for <strong>10 years</strong> (5 years hardcopy + 5 years
            electronic per RR 17-2013).
          </Bullet>
        </CardContent>
      </Card>
      <Callout type="warning">
        No TRRC after 1 hour? Check your spam folder. Still nothing? Re-submit from eBIRForms — duplicate
        submissions are deduplicated on BIR&apos;s side. Don&apos;t pay until you have a TRRC reference.
      </Callout>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 6 — Payment
// ─────────────────────────────────────────────────────────────────────────────

function PayGuide({ target }: { target: TargetFiling }) {
  const formCode = target.form === "1701Q" ? "1701Q" : "1701A";
  const returnPeriod =
    target.form === "1701Q"
      ? `${[3, 6, 9][((target.quarter ?? 1) - 1)]
          .toString()
          .padStart(2, "0")}/${target.year}` // MM/YYYY for end-of-quarter month
      : `12/${target.year}`;
  const amount = phpFormat(target.taxPayable + (target.status === "OVERDUE" && target.penaltyTotal ? (target.penaltyTotal - target.taxPayable) : 0));

  return (
    <div className="space-y-3">
      <Callout type="info">
        For all channels you&apos;ll need: <strong>TIN</strong> {target.taxPayable > 0 ? "(no dashes)" : ""},{" "}
        <strong>Branch Code 00000</strong>, <strong>Form {formCode}</strong>,{" "}
        <strong>Return Period {returnPeriod}</strong>, <strong>Tax Type IT</strong> (Income Tax),{" "}
        <strong>Amount {amount}</strong>.
      </Callout>

      <PayChannel
        icon={Smartphone}
        name="GCash"
        steps={[
          "Open GCash → Pay Bills → Government → BIR",
          "Form Series: 1700 — Form Number: " + formCode + " — Tax Type: IT",
          "Return Period: " + returnPeriod + " (end month of the period)",
          "TIN, Branch Code 00000, Amount: " + amount,
          "Confirm. Screenshot the GCash reference number — that's your eOR (electronic Official Receipt).",
        ]}
        free
      />
      <PayChannel
        icon={Smartphone}
        name="Maya"
        steps={[
          "Open Maya → Bills → Government → Bureau of Internal Revenue (BIR)",
          "Form: " + formCode + ", Tax Type: IT, Return Period: " + returnPeriod,
          "TIN + Branch Code 00000, enter " + amount,
          "Confirm. Save the Maya transaction reference.",
        ]}
        free
      />
      <PayChannel
        icon={Wallet}
        name="LandBank LinkBiz Portal"
        steps={[
          "Go to lbp-eservices.com/egps/portal → Pay Now → BIR",
          "Even if you don't have a LandBank account, you can pay via BancNet/Visa/Mastercard.",
          "Fill the same fields: Form " + formCode + ", Tax Type IT, Return Period " + returnPeriod,
          "₱30 convenience fee for non-LandBank cards. Save the LinkBiz confirmation PDF.",
        ]}
      />
      <PayChannel
        icon={Wallet}
        name="UnionBank Online"
        steps={[
          "UnionBank app → Pay Bills → Government → BIR",
          "Same fields as above. Confirm with your MPIN.",
          "Free for UnionBank account holders. Save the in-app reference number.",
        ]}
      />
      <PayChannel
        icon={Globe}
        name="MyEG Philippines"
        steps={[
          "Go to myeg.ph → Login → Government Services → BIR Payment",
          "Three-section form: Payment Details, Taxpayer Details, Summary",
          "Form Series: 1700 — Form Type: " + formCode + " — Tax Type: IT — Return Period: " + returnPeriod,
          "Pay via BancNet, Maya, GCash, card, or print an OTC slip for cash payment",
          "Save the email confirmation + PRN from BIR",
        ]}
      />
      <Callout type="info">
        Want a deep, field-by-field MyEG walkthrough tailored to <em>this</em> filing? Open the{" "}
        <Link href="/advisor/pay-with-myeg" className="text-primary underline">
          MyEG payment guide
        </Link>{" "}
        — it pre-computes every dropdown value so you can&apos;t typo the Return Period.
      </Callout>

      <Callout type="tip">
        After paying, return to the eBIRForms app and (optionally) <em>Attach Payment Details</em> — not
        required but neater for audit. Either way, save the payment reference: you&apos;ll enter it in Step{" "}
        {target.taxPayable > 0 ? "7" : "6"} so the app records this filing as complete.
      </Callout>
    </div>
  );
}

function PayChannel({
  icon: Icon,
  name,
  steps,
  free = false,
}: {
  icon: typeof Smartphone;
  name: string;
  steps: string[];
  free?: boolean;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon className="h-4 w-4 text-primary" />
            <CardTitle className="text-sm">{name}</CardTitle>
          </div>
          {free && (
            <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 px-1.5 py-0.5 rounded">
              FREE
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="pt-0 space-y-1.5 text-sm">
        {steps.map((s, i) => (
          <NumberedStep key={i} n={i + 1}>
            {s}
          </NumberedStep>
        ))}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 7 — Record back in app
// ─────────────────────────────────────────────────────────────────────────────

function RecordGuide({ target }: { target: TargetFiling }) {
  const href =
    target.form === "1701Q"
      ? `/filings/1701q?year=${target.year}&q=${target.quarter}`
      : `/filings/1701a?year=${target.year}`;
  return (
    <Card>
      <CardContent className="space-y-3 text-sm pt-5">
        <p>
          Open the matching wizard in this app and jump straight to the <em>Confirm</em> step. Enter the
          TRRC reference and (if any) the payment reference. The app stamps the filing as <em>filed</em>{" "}
          and clears it from the overdue/upcoming lists.
        </p>
        <Link href={href}>
          <Button size="sm" className="gap-1.5">
            <Wand2 className="h-3.5 w-3.5" />
            Open {target.form}
            {target.form === "1701Q" ? ` Q${target.quarter}` : ""} wizard
          </Button>
        </Link>
        <Callout type="tip">
          Also upload the saved Final Copy PDF and the TRRC email PDF to <Link href="/vault" className="text-primary hover:underline">the Vault</Link>{" "}
          (types <em>FILING_RECEIPT</em> and <em>PAYMENT_REF</em>). That makes audit prep one-click later.
        </Callout>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 8 — Common errors
// ─────────────────────────────────────────────────────────────────────────────

function ErrorsGuide() {
  return (
    <div className="space-y-2">
      <ErrorCard
        title='"Invalid TIN" on Validate'
        body="The eBIRForms profile has the wrong TIN or branch code. Open Profile in the app, fix it, save, then re-open the form. Your TIN must have no dashes."
      />
      <ErrorCard
        title='"You are not enrolled" on Submit'
        body="Your eFPS/eBIRForms account isn't activated yet. Check the activation email; click the link; wait up to 24 hours. Until activated, you can still file at the RDO with a printed copy."
      />
      <ErrorCard
        title="Submitted but no TRRC after 24 hours"
        body="Submit again. BIR deduplicates on their side. Then call your RDO's eServices section if still nothing — they can manually reissue."
      />
      <ErrorCard
        title="Wrong values discovered after submitting"
        body="File an Amended Return — same form, but tick Amended = Yes (Item 3 on 1701Q, Item 2 on 1701A). The amended return supersedes the original. If the amendment increases tax due, surcharge/interest applies only on the additional amount."
      />
      <ErrorCard
        title="GCash payment screen rejects the Return Period"
        body="Use the MM/YYYY format of the period-end month: Q1 = 03/YYYY, Q2 = 06/YYYY, Q3 = 09/YYYY, Annual = 12/YYYY."
      />
      <ErrorCard
        title="Paid via GCash but eBIRForms shows the return as unpaid"
        body="That's normal — eBIRForms doesn't sync with payment channels. As long as you have (a) the TRRC email and (b) the GCash reference, you are compliant. Record both in the Vault."
      />
    </div>
  );
}

function ErrorCard({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-sm font-semibold flex items-center gap-2">
        <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
        {title}
      </p>
      <p className="text-xs text-muted-foreground mt-1 leading-relaxed pl-5">{body}</p>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared building blocks
// ─────────────────────────────────────────────────────────────────────────────

function Subsection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-0">{children}</CardContent>
    </Card>
  );
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <span className="text-primary mt-1.5 leading-none">•</span>
      <span className="leading-relaxed">{children}</span>
    </div>
  );
}

function NumberedStep({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="shrink-0 h-5 w-5 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center mt-0.5">
        {n}
      </span>
      <span className="leading-relaxed text-sm">{children}</span>
    </div>
  );
}

function Callout({
  type,
  children,
}: {
  type: "info" | "warning" | "tip";
  children: React.ReactNode;
}) {
  const styles = {
    info: { border: "border-blue-300/40 bg-blue-50/40 dark:bg-blue-950/20", icon: Info, color: "text-blue-500" },
    warning: { border: "border-amber-400/40 bg-amber-50/60 dark:bg-amber-950/20", icon: AlertTriangle, color: "text-amber-500" },
    tip: { border: "border-emerald-300/40 bg-emerald-50/40 dark:bg-emerald-950/20", icon: CheckCircle2, color: "text-emerald-500" },
  };
  const s = styles[type];
  const Icon = s.icon;
  return (
    <div className={`rounded-lg border p-3 flex items-start gap-2 ${s.border}`}>
      <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${s.color}`} />
      <div className="text-xs leading-relaxed">{children}</div>
    </div>
  );
}
