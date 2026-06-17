/**
 * Step-by-step MyEG BIR Payment walkthrough.
 *
 * The user has already filed their return via eBIRForms (status="filed").
 * This page picks the most relevant unpaid filing and shows them how to settle
 * it via MyEG Philippines (myeg.ph) — a popular non-bank payment channel.
 *
 * MyEG's BIR Payment form has 3 steps:
 *   1. Payment Details (amount, TIN, branch, RDO, form series, form type, tax type, return period)
 *   2. Taxpayer Details (name, contact)
 *   3. Summary + payment method
 *
 * After paying, the user comes back to this page and clicks "Record payment"
 * which calls /api/filings/payment to attach the MyEG reference to the filing.
 */

import { prisma } from "@/lib/db";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Globe, FileCheck2, Wand2, Wallet, Mail, ListChecks, AlertTriangle, Info, CheckCircle2, ExternalLink } from "lucide-react";
import { phpFormat, dateLong } from "@/lib/format";
import { CopyableField } from "../file-with-ebirforms/copyable-field";
import { RecordPaymentForm } from "./record-payment-form";

export const dynamic = "force-dynamic";

interface UnpaidFiling {
  id: string;
  form: "1701Q" | "1701A";
  taxableYear: number;
  quarter: number | null;
  taxDuePHP: number;
  surchargePHP: number;
  interestPHP: number;
  compromisePHP: number;
  totalDue: number;
  dueDate: Date;
  filedAt: Date | null;
  paymentRef: string | null;
}

async function pickUnpaidFiling(preferredId?: string): Promise<{
  target: UnpaidFiling | null;
  profile: Awaited<ReturnType<typeof prisma.taxpayerProfile.findFirst>>;
  otherUnpaid: UnpaidFiling[];
}> {
  const [profile, filings] = await Promise.all([
    prisma.taxpayerProfile.findFirst(),
    prisma.filing.findMany({
      where: {
        status: { in: ["filed", "amended"] },
      },
      orderBy: { dueDate: "asc" },
    }),
  ]);

  // "Unpaid" = filed but no paymentRef AND tax due > 0 (₱0 returns don't need payment)
  const unpaid: UnpaidFiling[] = filings
    .filter((f) => !f.paymentRef && f.taxDuePHP > 0 && (f.form === "1701Q" || f.form === "1701A"))
    .map((f) => ({
      id: f.id,
      form: f.form as "1701Q" | "1701A",
      taxableYear: f.taxableYear,
      quarter: f.quarter,
      taxDuePHP: f.taxDuePHP,
      surchargePHP: f.surchargePHP,
      interestPHP: f.interestPHP,
      compromisePHP: f.compromisePHP,
      totalDue: f.taxDuePHP + f.surchargePHP + f.interestPHP + f.compromisePHP,
      dueDate: f.dueDate,
      filedAt: f.filedAt,
      paymentRef: f.paymentRef,
    }));

  // Pick preferred (from ?filing=id) or oldest-due first
  const target = preferredId
    ? unpaid.find((f) => f.id === preferredId) ?? unpaid[0] ?? null
    : unpaid[0] ?? null;
  const otherUnpaid = target ? unpaid.filter((f) => f.id !== target.id) : unpaid;

  return { target, profile, otherUnpaid };
}

function returnPeriodFor(target: UnpaidFiling): string {
  if (target.form === "1701A") {
    return `12/31/${target.taxableYear}`;
  }
  const endMonth = [3, 6, 9][((target.quarter ?? 1) - 1)];
  const endDay = endMonth === 3 ? 31 : 30; // Mar 31, Jun 30, Sep 30
  return `${String(endMonth).padStart(2, "0")}/${endDay}/${target.taxableYear}`;
}

function formSeriesFor(): string {
  return "1700 (Income Tax Returns)";
}

function targetLabel(target: UnpaidFiling): string {
  return target.form === "1701Q"
    ? `1701Q Q${target.quarter} TY ${target.taxableYear}`
    : `1701A TY ${target.taxableYear}`;
}

export default async function PayWithMyegGuide({
  searchParams,
}: {
  searchParams: Promise<{ filing?: string }>;
}) {
  const sp = await searchParams;
  const { target, profile, otherUnpaid } = await pickUnpaidFiling(sp.filing);

  return (
    <div className="space-y-10 max-w-4xl mx-auto">
      <PageHeader target={target} />

      {!target ? (
        <NoUnpaid />
      ) : (
        <>
          <ContextStrip target={target} otherUnpaid={otherUnpaid} />

          <Section num={1} icon={Globe} title="Open MyEG and sign in">
            <SignInGuide />
          </Section>

          <Section num={2} icon={FileCheck2} title="Navigate to BIR Payment">
            <NavigateGuide />
          </Section>

          <Section
            num={3}
            icon={Wand2}
            title="Fill the Payment Details panel"
            help="Click any value to copy. Paste into the MyEG form."
          >
            <PaymentDetailsFields target={target} profile={profile} />
          </Section>

          <Section num={4} icon={FileCheck2} title="Fill the Taxpayer Details panel">
            <TaxpayerDetailsFields profile={profile} />
          </Section>

          <Section num={5} icon={Wallet} title="Review Summary and pay">
            <PaymentGuide target={target} />
          </Section>

          <Section num={6} icon={Mail} title="Save the confirmation email">
            <ConfirmationGuide />
          </Section>

          <Section num={7} icon={ListChecks} title="Record the payment back in this app">
            <RecordPaymentForm
              filingId={target.id}
              label={targetLabel(target)}
              suggestedAmount={target.totalDue}
            />
          </Section>

          <Section num={8} icon={AlertTriangle} title="If anything goes wrong">
            <TroubleshootingGuide />
          </Section>
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Header + context
// ─────────────────────────────────────────────────────────────────────────────

function PageHeader({ target }: { target: UnpaidFiling | null }) {
  return (
    <div>
      <Link href="/advisor" className="text-xs text-muted-foreground hover:text-foreground">
        « Back to Advisor
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight mt-1">Pay with MyEG</h1>
      <p className="text-muted-foreground text-sm mt-1">
        Step-by-step walkthrough for settling a filed BIR return via{" "}
        <a href="https://myeg.ph" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-0.5">
          myeg.ph <ExternalLink className="h-3 w-3" />
        </a>
        {target ? " — tailored to your latest unpaid filing." : "."}
      </p>
    </div>
  );
}

function ContextStrip({
  target,
  otherUnpaid,
}: {
  target: UnpaidFiling;
  otherUnpaid: UnpaidFiling[];
}) {
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <p className="text-[10px] uppercase tracking-wider font-semibold text-primary">Paying now</p>
          <p className="text-lg font-semibold mt-0.5">{targetLabel(target)}</p>
          <p className="text-xs text-muted-foreground mt-1">
            Filed {target.filedAt ? dateLong(target.filedAt) : "—"} · Statutory due {dateLong(target.dueDate)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">Total to pay</p>
          <p className="text-2xl font-bold tabular-nums">{phpFormat(target.totalDue)}</p>
          {(target.surchargePHP + target.interestPHP + target.compromisePHP) > 0 && (
            <p className="text-[10px] text-muted-foreground">
              Basic {phpFormat(target.taxDuePHP)} + penalty{" "}
              {phpFormat(target.surchargePHP + target.interestPHP + target.compromisePHP)}
            </p>
          )}
        </div>
      </div>
      {otherUnpaid.length > 0 && (
        <div className="mt-4 pt-4 border-t border-primary/20 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{otherUnpaid.length} other unpaid filing{otherUnpaid.length === 1 ? "" : "s"}:</span>{" "}
          {otherUnpaid.slice(0, 3).map((f, i) => (
            <span key={f.id}>
              <Link
                href={`/advisor/pay-with-myeg?filing=${f.id}`}
                className="text-primary hover:underline"
              >
                {targetLabel(f)}
              </Link>
              {i < Math.min(otherUnpaid.length, 3) - 1 ? ", " : ""}
            </span>
          ))}
          {otherUnpaid.length > 3 && ` + ${otherUnpaid.length - 3} more`}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// No unpaid filings
// ─────────────────────────────────────────────────────────────────────────────

function NoUnpaid() {
  return (
    <Card>
      <CardContent className="py-12 text-center">
        <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto mb-3" />
        <p className="font-semibold">No unpaid filings</p>
        <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
          Every filed return in the app already has a payment reference recorded, or has ₱0 due.
          This guide activates when you have a filed-but-unpaid 1701Q or 1701A.
        </p>
        <Link href="/filings" className="inline-block mt-4">
          <Button size="sm" variant="outline">Open filings</Button>
        </Link>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Section + helper components
// ─────────────────────────────────────────────────────────────────────────────

function Section({
  num,
  icon: Icon,
  title,
  help,
  children,
}: {
  num: number;
  icon: typeof Globe;
  title: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="h-7 w-7 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center shrink-0">
          {num}
        </div>
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
          <h2 className="text-base font-semibold">{title}</h2>
        </div>
      </div>
      {help && <p className="text-xs text-muted-foreground pl-10">{help}</p>}
      <div className="pl-10">{children}</div>
    </section>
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

// ─────────────────────────────────────────────────────────────────────────────
// Step 1 — sign in
// ─────────────────────────────────────────────────────────────────────────────

function SignInGuide() {
  return (
    <Card>
      <CardContent className="space-y-2 text-sm pt-5">
        <NumberedStep n={1}>
          Go to{" "}
          <a href="https://www.myeg.ph" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-0.5">
            myeg.ph <ExternalLink className="h-3 w-3" />
          </a>
          .
        </NumberedStep>
        <NumberedStep n={2}>
          Click <strong>Login</strong> at the top right. Use your registered email/phone number
          (or create an account if it&apos;s your first time — verification is one-time via OTP).
        </NumberedStep>
        <NumberedStep n={3}>
          On the home page, hover <strong>Government Services</strong> → click <strong>BIR Payment</strong>.
        </NumberedStep>
        <Callout type="tip">
          MyEG accepts BancNet ATMs, credit / debit cards, Maya, GCash, and over-the-counter bayad
          options. Convenience fee varies by channel (typically ₱25–₱50) — shown on the Summary page
          before you confirm.
        </Callout>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 2 — navigate
// ─────────────────────────────────────────────────────────────────────────────

function NavigateGuide() {
  return (
    <Card>
      <CardContent className="space-y-2 text-sm pt-5">
        <NumberedStep n={1}>
          From the Government Services landing, you should see the <strong>BIR Payment</strong> tile.
          Click <strong>Pay Now</strong>.
        </NumberedStep>
        <NumberedStep n={2}>
          You&apos;ll land on a page titled <em>BIR Payment</em> with three collapsed sections:
          <strong> Payment Details</strong>, <strong>Taxpayer Details</strong>, and <strong>Summary</strong>.
        </NumberedStep>
        <Callout type="info">
          MyEG explicitly warns: <em>BIR does not allow online processing of refunds due to
          incorrect details in the payment.</em> Triple-check TIN, branch code, form type, and
          return period before submitting. The copyable fields in the next step come straight
          from your records to eliminate typos.
        </Callout>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 3 — Payment Details fields
// ─────────────────────────────────────────────────────────────────────────────

function PaymentDetailsFields({
  target,
  profile,
}: {
  target: UnpaidFiling;
  profile: Awaited<ReturnType<typeof prisma.taxpayerProfile.findFirst>>;
}) {
  const tin = profile?.tin ?? "—";
  // MyEG's TIN field accepts the 9-digit base; drop branch suffix and dashes.
  const tinNoBranch = tin.split("-").slice(0, 3).join("");
  const branchCode = profile?.branchCode ?? "00000";
  const rdo = profile?.rdoCode ?? "003";
  const rdoLabel = profile?.rdoName ?? `RDO ${rdo}`;
  const returnPeriod = returnPeriodFor(target);
  const formCode = target.form;
  const formSeriesLabel = formSeriesFor();

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Section 1 — Payment Details</CardTitle>
        <CardDescription className="text-xs">
          The first panel on MyEG. Click each row to copy.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-0">
        <CopyableField
          label="Pay Amount"
          value={target.totalDue.toFixed(2)}
          display={phpFormat(target.totalDue)}
          hint="Basic tax + surcharge + interest + compromise. If BIR's officer computed a different total, type their number into MyEG instead — then enter the actual paid amount in Step 7 below so the app's Filing total catches up."
          highlight
        />
        <CopyableField
          label="Taxpayer Identification Number (TIN)"
          value={tinNoBranch}
          display={tin}
          hint="MyEG accepts the 9-digit base TIN (no dashes, no branch suffix)."
        />
        <CopyableField
          label="Branch Code"
          value={branchCode}
          hint="Almost always 00000 for individual taxpayers."
        />
        <CopyableField
          label="Revenue District Office (RDO)"
          value={rdo}
          display={`${rdo} — ${rdoLabel}`}
          hint="From your COR. Pick the matching item in the MyEG dropdown."
        />
        <CopyableField
          label="Form Series"
          value="1700"
          display={formSeriesLabel}
          hint="Choose the series that contains your form. Individual income tax = 1700 Series."
        />
        <CopyableField
          label="Form Type"
          value={formCode}
          hint={target.form === "1701Q" ? "Quarterly Income Tax Return for Self-Employed Individuals." : "Annual Income Tax Return for Individuals Earning Purely from Business / Profession (8%)."}
        />
        <CopyableField
          label="Tax Type"
          value="IT"
          display="IT (Income Tax)"
          hint='Pick "IT" — Income Tax. MyEG also lists VT (VAT), WC/WB/WE (Withholding), etc. — none of those apply here.'
        />
        <CopyableField
          label="Return Period"
          value={returnPeriod}
          hint={
            target.form === "1701A"
              ? `Annual return ends December 31, ${target.taxableYear}.`
              : `Quarter ${target.quarter} ends ${returnPeriod.slice(0, 5)} of ${target.taxableYear}.`
          }
        />
        <div className="mt-3 pt-3 border-t">
          <p className="text-[11px] text-muted-foreground">
            Click <strong>Enter Details</strong> on MyEG to advance to Section 2.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 4 — Taxpayer Details
// ─────────────────────────────────────────────────────────────────────────────

function TaxpayerDetailsFields({
  profile,
}: {
  profile: Awaited<ReturnType<typeof prisma.taxpayerProfile.findFirst>>;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Section 2 — Taxpayer Details</CardTitle>
        <CardDescription className="text-xs">
          MyEG pre-fills most fields from your account, but verify each row.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-0">
        <CopyableField
          label="Taxpayer Name"
          value={profile?.fullName ?? "—"}
          hint="As registered on your COR (LAST, FIRST [SUFFIX] MIDDLE)."
        />
        <CopyableField
          label="Registered Address"
          value={profile?.registeredAddress ?? "—"}
          hint="Should match your COR exactly."
        />
        <CopyableField
          label="ZIP Code"
          value="2506"
          hint="Adjust to match your registered address ZIP."
        />
        <Callout type="info">
          Email and contact number are pulled from your MyEG account profile. The BIR receipt
          (eOR) is emailed to that address — double-check it&apos;s an email you actually monitor.
        </Callout>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 5 — Pay
// ─────────────────────────────────────────────────────────────────────────────

function PaymentGuide({ target }: { target: UnpaidFiling }) {
  return (
    <Card>
      <CardContent className="space-y-3 text-sm pt-5">
        <NumberedStep n={1}>
          Click <strong>Submit</strong> at the bottom. MyEG shows the Summary panel with all your
          entries plus a payment-method picker.
        </NumberedStep>
        <NumberedStep n={2}>
          Pick a payment channel:
          <ul className="mt-1 ml-1 space-y-0.5 text-xs text-muted-foreground list-disc pl-4">
            <li><strong>BancNet ATM debit</strong> — most common, ~₱25 convenience fee.</li>
            <li><strong>Maya / GCash</strong> — sometimes flagged as &quot;e-wallet&quot;, similar fee.</li>
            <li><strong>Credit / debit card</strong> — Visa/Mastercard; higher fee (~3%).</li>
            <li><strong>Over-the-counter (Bayad, ECPay, 7-Eleven)</strong> — print the slip, pay in cash within 3 days.</li>
          </ul>
        </NumberedStep>
        <NumberedStep n={3}>
          Confirm. MyEG charges the convenience fee + the {phpFormat(target.totalDue)} to your
          chosen channel and shows a transaction reference number.
        </NumberedStep>
        <NumberedStep n={4}>
          Take a screenshot of the confirmation page. Copy the <strong>MyEG transaction ID</strong>{" "}
          and any <strong>BIR payment reference</strong> shown — you&apos;ll need both for the
          final step.
        </NumberedStep>
        <Callout type="warning">
          If the page hangs or the browser disconnects after you click <em>Confirm</em>, do NOT
          retry the same payment until you check your email — MyEG processes the request server-side
          and a second confirmation may double-charge. Wait for the email, or check{" "}
          <a href="https://www.myeg.ph/" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
            MyEG → Inquiries
          </a>{" "}
          to verify the status.
        </Callout>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 6 — confirmation email
// ─────────────────────────────────────────────────────────────────────────────

function ConfirmationGuide() {
  return (
    <Card>
      <CardContent className="space-y-2 text-sm pt-5">
        <NumberedStep n={1}>
          Within 5–15 minutes you should receive an email from{" "}
          <code className="text-[11px] bg-muted px-1 py-0.5 rounded">noreply@myeg.ph</code>{" "}
          with the subject line like <em>&quot;BIR Payment Confirmation&quot;</em>.
        </NumberedStep>
        <NumberedStep n={2}>
          The email contains the official <strong>MyEG transaction ID</strong> and a{" "}
          <strong>Payment Reference Number (PRN)</strong> from BIR. Save the PDF attachment — that
          is your electronic Official Receipt (eOR) and serves as proof of payment in any audit.
        </NumberedStep>
        <NumberedStep n={3}>
          Upload the PDF to your Vault: open <Link href="/vault" className="text-primary hover:underline">Vault</Link>{" "}
          → click <strong>Upload Document</strong> → choose <em>Payment reference — BIR payment confirmation</em>.
        </NumberedStep>
        <Callout type="tip">
          BIR retention rule (RR 5-2014): keep proof of payment for at least 10 years. The Vault
          backup + your downloaded JSON backup (Settings → Data backup) together cover this.
        </Callout>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Step 8 — troubleshooting
// ─────────────────────────────────────────────────────────────────────────────

function TroubleshootingGuide() {
  return (
    <Card>
      <CardContent className="space-y-3 text-sm pt-5">
        <Trouble
          q="No confirmation email after 30 minutes"
          a="Sign back into MyEG and open the Inquiries page (footer link). Look up the transaction by date or reference. If status is still &quot;Processing&quot;, give it another hour. If it shows &quot;Failed&quot;, the charge usually reverses within 2–3 banking days — verify with your card / e-wallet."
        />
        <Trouble
          q="Wrong TIN or Branch Code on the receipt"
          a="MyEG cannot reverse this online — they explicitly say so on the form. File BIR Form 1914 (Application for Tax Credit/Refund) at your RDO with the original eOR and a sworn statement. Realistically, pay again with the correct details first, then file 1914 — the refund process takes 6+ months."
        />
        <Trouble
          q="Wrong Form Type (e.g. paid 1701 when it should be 1701A)"
          a="Same recovery path as wrong TIN — BIR will not move funds between form types online. The cleaner fix is to amend the original return using the correct form number and pay again, then claim the misposted payment via 1914."
        />
        <Trouble
          q='Return Period mismatch (paid 03/31/2026 instead of 12/31/2025)'
          a="Common cause: ticking the current quarter instead of the period the return covers. Same recovery — pay again with the correct period; file 1914 for the misposted one. The app's &quot;Return Period&quot; field above is computed from your records to prevent this."
        />
        <Trouble
          q="Amount slightly off (centavos)"
          a="MyEG rounds to two decimals. If your computed amount is ₱13,570.86 and MyEG accepted ₱13,570.86 exactly, you're fine. If you accidentally typed ₱13,570.00, pay the ₱0.86 difference as a separate small payment (or eat the deficiency — BIR rarely chases sub-peso amounts but it's technically a balance)."
        />
      </CardContent>
    </Card>
  );
}

function Trouble({ q, a }: { q: string; a: string }) {
  return (
    <div className="border-l-2 border-amber-400/40 pl-3 py-1">
      <p className="text-sm font-medium">{q}</p>
      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{a}</p>
    </div>
  );
}
