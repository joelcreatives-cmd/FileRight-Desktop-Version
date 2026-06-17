"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import {
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Copy,
  AlertTriangle,
  Info,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { phpFormat, dateLong, monoNumber } from "@/lib/format";

/* ---- types ---- */
type WizardData = {
  profile: {
    tin: string;
    fullName: string;
    registeredAddress: string;
    rdoCode: string;
    rdoName: string;
    regime: string;
  } | null;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  thisQGross: number;
  prevQGross: number;
  ytdGross: number;
  ytdTaxDue: number;
  ytdCwt: number;
  thisQCwt: number;
  taxPayable: number;
  mixedIncome: boolean;
  deduction: number;
  taxableBase: number;
  deadline: { effectiveDate: Date | string; label: string } | null;
  deadlineClassified: { daysUntil: number; bucket: string } | null;
  penalty: {
    basicTax: number;
    surcharge: number;
    interest: number;
    compromise: number;
    totalDue: number;
    daysLate: number;
    notes: string[];
    isMicroSmall: boolean;
  } | null;
  alreadyFiled: { id: string; status: string } | null;
  noPayment: boolean;
};

const QUARTER_MONTHS = ["Jan–Mar", "Apr–Jun", "Jul–Sep", "Oct–Dec"];
const STEPS = ["Numbers", "eBIRForms", "Pay", "Confirm"];

/* ---- main component ---- */
export function WizardClient({ data }: { data: WizardData }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  // High-water mark — tabs can't jump to steps not yet reached (no skipping to Confirm).
  const [maxStep, setMaxStep] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [paymentRef, setPaymentRef] = useState("");
  const [trrc, setTrrc] = useState(""); // Tax Return Receipt Confirmation number
  const [filedAt, setFiledAt] = useState(() => {
    // PH timezone default — see lib/format.ts:todayIsoPh
    const ph = new Date(Date.now() + 8 * 60 * 60 * 1000);
    return ph.toISOString().slice(0, 10);
  });
  const [isPending, startTransition] = useTransition();
  const [done, setDone] = useState(false);

  // Advance the high-water mark during render (React's recommended alternative to a
  // state-syncing effect) so forward step buttons unlock tabs as the user progresses.
  if (step > maxStep) setMaxStep(step);

  const isLate = (data.deadlineClassified?.daysUntil ?? 0) < 0;
  const dueLabel = data.deadline ? dateLong(data.deadline.effectiveDate) : "N/A";
  const daysUntil = data.deadlineClassified?.daysUntil ?? 0;

  function copyToClipboard(value: string, label: string) {
    navigator.clipboard.writeText(value).then(() => toast.success(`${label} copied`));
  }

  function handleMark() {
    startTransition(async () => {
      const res = await fetch("/api/filings/mark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          form: "1701Q",
          taxableYear: data.year,
          quarter: data.quarter,
          taxDuePHP: data.taxPayable,
          filedAt,
          paymentRef: paymentRef || undefined,
          trrc: trrc || undefined,
          status: "filed",
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error ?? "Could not save filing.");
        return;
      }
      toast.success("Filing marked as done!");
      setDone(true);
      router.refresh();
    });
  }

  if (done) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center space-y-4">
        <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
        <h1 className="text-2xl font-semibold">1701Q Q{data.quarter} {data.year} — Filed!</h1>
        <p className="text-muted-foreground text-sm">
          The filing has been recorded. Your dashboard and filings list will reflect the new status.
        </p>
        <Button onClick={() => router.push("/filings")}>Back to Filings</Button>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-3xl mx-auto">
      {/* Header */}
      <div>
        <div className="flex items-center gap-3 mb-1">
          <h1 className="text-3xl font-semibold tracking-tight">
            Form 1701Q — Q{data.quarter} {data.year}
          </h1>
          {isLate ? (
            <Badge variant="destructive">Late</Badge>
          ) : daysUntil <= 3 ? (
            <Badge variant="secondary">Due soon</Badge>
          ) : (
            <Badge variant="outline">In {daysUntil}d</Badge>
          )}
        </div>
        <p className="text-muted-foreground text-sm">
          {QUARTER_MONTHS[data.quarter - 1]} {data.year} · Due {dueLabel} · Filed via eBIRForms
        </p>
      </div>

      {/* Already filed notice */}
      {data.alreadyFiled && (
        <div className="rounded-lg border border-emerald-400/40 bg-emerald-50/40 p-4 flex items-start gap-3">
          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-medium text-emerald-700">Already filed</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              This quarter has been marked as {data.alreadyFiled.status}. You can re-run this wizard
              to file an amended return if needed.
            </p>
          </div>
        </div>
      )}

      {/* No-payment-return reminder — BIR requires filing even with zero tax */}
      {data.noPayment && !data.alreadyFiled && (
        <div className="rounded-lg border border-blue-400/40 bg-blue-50/40 p-4 flex items-start gap-3">
          <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-medium text-blue-700">No tax due — but still file</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Under BIR rules, 1701Q must be filed every quarter even when no tax is
              payable (₱0). Skipping a no-payment return triggers a ₱500 compromise
              penalty (EOPT-reduced for Micro taxpayers, RR 6-2024). eBIRForms accepts
              ₱0 returns — proceed normally.
            </p>
          </div>
        </div>
      )}

      {/* Late penalty notice */}
      {isLate && data.penalty && (
        <div className="rounded-lg border border-red-400/40 bg-red-50/40 p-4 text-sm space-y-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />
            <p className="font-semibold text-destructive">
              {data.penalty.daysLate} days late — estimated total: {phpFormat(data.penalty.totalDue)}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground sm:grid-cols-3">
            <div>Basic tax: {phpFormat(data.penalty.basicTax)}</div>
            <div>Surcharge: {phpFormat(data.penalty.surcharge)}</div>
            <div>Interest: {phpFormat(data.penalty.interest)}</div>
            <div className="col-span-2 sm:col-span-3">
              Compromise: {phpFormat(data.penalty.compromise)}
              {data.penalty.isMicroSmall ? " · penalties EOPT-reduced (RR 6-2024)" : ""}
            </div>
          </div>
          <p className="text-xs text-muted-foreground italic">
            Exact amount is confirmed when you submit at eBIRForms/RDO.
          </p>
        </div>
      )}

      {/* Step tabs — future (unvisited) steps are disabled so the flow can't be skipped */}
      <div className="flex items-center gap-1 flex-wrap">
        {STEPS.map((s, i) => {
          const locked = i > maxStep;
          return (
            <button
              key={s}
              onClick={() => !locked && setStep(i)}
              disabled={locked}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                i === step
                  ? "bg-primary text-primary-foreground"
                  : i < step
                    ? "bg-emerald-100 text-emerald-700"
                    : locked
                      ? "bg-muted text-muted-foreground/50 cursor-not-allowed"
                      : "bg-muted text-muted-foreground"
              }`}
            >
              {i < step && <CheckCircle2 className="h-3 w-3" />}
              {s}
            </button>
          );
        })}
      </div>

      {/* ── Step 0: Numbers ── */}
      {step === 0 && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Computed values from your records</CardTitle>
              <CardDescription>
                These numbers come from payments in your Cash Receipt Journal for Q{data.quarter} {data.year}.
                Verify they match your bank statements before proceeding.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-0">
              <FieldRow label="Gross receipts this quarter" value={data.thisQGross} highlight />
              <FieldRow label={`Gross receipts, prior quarter(s) (Q1${data.quarter > 2 ? "–Q" + (data.quarter - 1) : ""})`} value={data.prevQGross} />
              <FieldRow label="Total YTD gross receipts" value={data.ytdGross} />
              {!data.mixedIncome && (
                <FieldRow label="Less: ₱250,000 annual deduction" value={-data.deduction} sign />
              )}
              {data.mixedIncome && (
                <FieldRow
                  label="₱250k deduction (N/A for mixed-income — RR 8-2018)"
                  value={0}
                  isText
                />
              )}
              <FieldRow label="Taxable income (YTD − deduction, floor 0)" value={data.taxableBase} />
              <FieldRow label="8% income tax rate" value="8%" isText />
              <FieldRow label="YTD income tax due (taxable × 8%)" value={data.ytdTaxDue} />
              {data.ytdCwt > 0 && (
                <FieldRow label="Less: Creditable Withholding Tax (YTD from 2307s)" value={-data.ytdCwt} sign />
              )}
              <FieldRow label="Less: taxes paid in prior quarters" value={data.prevQGross > 0 ? -(data.ytdTaxDue - data.ytdCwt - data.taxPayable) : 0} sign />
              <Separator className="my-3" />
              <FieldRow
                label={data.noPayment ? "Tax payable (no-payment return)" : "Tax payable for this 1701Q"}
                value={data.taxPayable}
                highlight
                big
              />
            </CardContent>
          </Card>

          {data.noPayment && (
            <div className="rounded-lg border border-blue-300/40 bg-blue-50/40 p-3 flex items-start gap-2 text-sm">
              <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
              <p className="text-muted-foreground text-xs leading-relaxed">
                Tax payable is ₱0 — {data.ytdCwt > 0 ? "Creditable Withholding Tax has covered it (or your YTD is below the threshold)." : "your YTD income has not yet exceeded the ₱250,000 deduction."}
                {" "}You still must file a no-payment return — skipping it incurs a ₱500 compromise penalty (EOPT-reduced for Micro taxpayers).
              </p>
            </div>
          )}

          <Button className="w-full gap-2" onClick={() => setStep(1)}>
            Looks right — proceed to eBIRForms guide
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* ── Step 1: eBIRForms Guide ── */}
      {step === 1 && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">eBIRForms — field-by-field guide</CardTitle>
              <CardDescription>
                Open eBIRForms, select <strong>BIR Form 1701Q (2018 ENCS)</strong>, then fill in the
                values below. Click any value to copy it.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Background Information */}
              <Section title="Part I — Background Information">
                <FormField label="Item 1 — Taxable Year" value={String(data.year)} onCopy={copyToClipboard} />
                <FormField label="Item 2A — Quarter" value={String(data.quarter)} onCopy={copyToClipboard} />
                <FormField label="Item 3 — TIN" value={data.profile?.tin ?? "—"} onCopy={copyToClipboard} />
                <FormField label="Item 4 — RDO Code" value={data.profile?.rdoCode ?? "003"} onCopy={copyToClipboard} />
                <FormField label="Item 6 — Registered Name" value={data.profile?.fullName ?? "—"} onCopy={copyToClipboard} />
                <FormField label="Item 9 — Registered Address" value={data.profile?.registeredAddress ?? ""} onCopy={copyToClipboard} />
                <FormField label="Item 17 — Type of Return" value="1 (Original)" note="Select '1' for Original Return. If amending, select '2'." onCopy={copyToClipboard} />
              </Section>

              {/* 8% Rate Computation */}
              <Section title="Part II — 8% Income Tax Rate Option">
                <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
                  In eBIRForms 1701Q, tick the box for the <strong>8% Income Tax Rate Option</strong>.
                  The lines below correspond to the 8% section of the form.
                </p>
                <FormField
                  label="Line 23 — Gross Sales/Receipts this quarter"
                  value={phpFormat(data.thisQGross)}
                  rawValue={data.thisQGross.toFixed(0)}
                  onCopy={copyToClipboard}
                  highlight
                />
                <FormField
                  label="Line 24 — Gross Receipts, previous quarter(s)"
                  value={phpFormat(data.prevQGross)}
                  rawValue={data.prevQGross.toFixed(0)}
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Line 25 — Total YTD Gross (23 + 24)"
                  value={phpFormat(data.ytdGross)}
                  rawValue={data.ytdGross.toFixed(0)}
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Line 26 — Less: ₱250,000 deduction"
                  value={data.mixedIncome ? "0.00" : "250000.00"}
                  note={
                    data.mixedIncome
                      ? "Enter ₱0 — the ₱250,000 allowance does NOT apply to mixed-income earners under 8% (RR 8-2018)."
                      : "Enter 250000 in Q1. For Q2–Q4, eBIRForms may auto-compute; enter 250000 if blank."
                  }
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Line 27 — Taxable Income (25 − 26, floor 0)"
                  value={phpFormat(data.taxableBase)}
                  rawValue={data.taxableBase.toFixed(0)}
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Line 28A — Tax Rate"
                  value="8%"
                  note="eBIRForms auto-fills this when you choose the 8% option."
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Line 28B — Income Tax Due (27 × 8%)"
                  value={phpFormat(data.ytdTaxDue)}
                  rawValue={data.ytdTaxDue.toFixed(0)}
                  onCopy={copyToClipboard}
                />
                {data.ytdCwt > 0 && (
                  <FormField
                    label="Less: Creditable Withholding Tax (sum of 2307s YTD — attach SAWT)"
                    value={phpFormat(data.ytdCwt)}
                    rawValue={data.ytdCwt.toFixed(0)}
                    note="Sum of all BIR Form 2307 certificates received YTD. Submit the SAWT (Summary Alphalist) with the 1701Q."
                    onCopy={copyToClipboard}
                  />
                )}
                <FormField
                  label="Line 29 — Less: Prior quarterly taxes paid"
                  value={phpFormat(data.ytdTaxDue - data.ytdCwt - data.taxPayable)}
                  rawValue={(data.ytdTaxDue - data.ytdCwt - data.taxPayable).toFixed(0)}
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Line 30 — Tax Payable (28B − 29)"
                  value={phpFormat(data.taxPayable)}
                  rawValue={data.taxPayable.toFixed(0)}
                  onCopy={copyToClipboard}
                  highlight
                />
              </Section>

              <div className="rounded-md border border-amber-400/30 bg-amber-50/50 p-3 text-xs text-amber-700 leading-relaxed">
                <strong>After filling:</strong> Click <em>Validate</em> in eBIRForms (it checks for blank
                required fields), then click <em>Final Copy</em> → <em>Submit</em>. eBIRForms will send
                a Tax Return Receipt Confirmation (TRRC) email — save it.
              </div>
            </CardContent>
          </Card>

          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep(0)} className="gap-2">
              <ChevronLeft className="h-4 w-4" /> Back
            </Button>
            <Button className="flex-1 gap-2" onClick={() => setStep(2)}>
              I submitted eBIRForms — proceed to payment <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 2: Pay ── */}
      {step === 2 && (
        <div className="space-y-4">
          {data.noPayment ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">No payment required</CardTitle>
                <CardDescription>
                  Tax payable is ₱0 — this is a no-payment return. No payment channel needed.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  eBIRForms will still let you submit. After submission you will receive the TRRC email.
                  Proceed to the <strong>Confirm</strong> step to record this in your app.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Pay the tax due</CardTitle>
                <CardDescription>
                  {phpFormat(data.taxPayable)} due — choose one of the free payment channels below.
                  {isLate && data.penalty && (
                    <span className="text-destructive ml-1">
                      (+ ~{phpFormat(data.penalty.totalDue - data.taxPayable)} estimated penalties)
                    </span>
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <PayChannel
                  name="GCash"
                  steps={[
                    "Open GCash → Pay Bills → Government",
                    'Search for "BIR" → select "Bureau of Internal Revenue"',
                    `Enter: Form Series 1700 → Form Type 1701Q → TIN ${data.profile?.tin ?? "—"}`,
                    `Amount: ${phpFormat(data.taxPayable)} (or total with penalties if late)`,
                    `Period: ${data.year}${(["01","04","07","10"] as const)[data.quarter - 1]} (YYYYMM — first month of Q${data.quarter})`,
                    "Confirm → screenshot the GCash reference number",
                  ]}
                />
                <PayChannel
                  name="Maya"
                  steps={[
                    "Open Maya → Pay Bills → Government",
                    'Select "Bureau of Internal Revenue (BIR)"',
                    "Follow the same fields as GCash above",
                    "Save the Maya confirmation screenshot",
                  ]}
                />
                <PayChannel
                  name="LandBank Link.BizPortal"
                  steps={[
                    "Go to linkbizportal.com and log in",
                    'Select "Pay Tax" → Form 1701Q',
                    "Enter your TIN and the payment details",
                    "Select your LandBank account or eLink Prepaid card",
                    "Print / save the payment confirmation",
                  ]}
                  url="https://www.linkbizportal.com"
                />
              </CardContent>
            </Card>
          )}

          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep(1)} className="gap-2">
              <ChevronLeft className="h-4 w-4" /> Back
            </Button>
            <Button className="flex-1 gap-2" onClick={() => setStep(3)}>
              Payment done — confirm filing <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 3: Confirm ── */}
      {step === 3 && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Record the filing</CardTitle>
              <CardDescription>
                Save the TRRC email reference and payment confirmation. This marks Q{data.quarter} {data.year} as filed.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field>
                <Label>Date filed</Label>
                <Input type="date" value={filedAt} onChange={(e) => setFiledAt(e.target.value)} />
              </Field>
              <Field>
                <Label>TRRC / eBIRForms reference number <span className="text-muted-foreground">(optional)</span></Label>
                <Input
                  placeholder="e.g. 1000000012345678"
                  value={trrc}
                  onChange={(e) => setTrrc(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Found in the Tax Return Receipt Confirmation email from eBIRForms.
                </p>
              </Field>
              {!data.noPayment && (
                <Field>
                  <Label>Payment reference / GCash / Maya / LandBank confirmation <span className="text-muted-foreground">(optional)</span></Label>
                  <Input
                    placeholder="e.g. 0000012345678"
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                  />
                </Field>
              )}

              <div className="rounded-md border p-3 bg-muted/40 text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Form</span>
                  <span className="font-medium">1701Q Q{data.quarter} TY {data.year}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tax due</span>
                  <span className={`font-semibold ${monoNumber}`}>{phpFormat(data.taxPayable)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Deadline</span>
                  <span>{dueLabel} {isLate && <span className="text-destructive text-xs ml-1">(late)</span>}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep(2)} className="gap-2">
              <ChevronLeft className="h-4 w-4" /> Back
            </Button>
            <Button className="flex-1" onClick={() => setConfirmOpen(true)} disabled={isPending}>
              {isPending ? "Saving…" : `Mark Q${data.quarter} ${data.year} as Filed`}
            </Button>
          </div>
        </div>
      )}

      {/* Confirm before recording the filing — changes compliance state and (for
          Q1) locks the 8% election for the year; only reversible via an amendment. */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark 1701Q Q{data.quarter} TY {data.year} as filed?</DialogTitle>
            <DialogDescription>
              This records the quarterly return as filed in FileRight (it does not
              submit to BIR — file and pay via eBIRForms first). Only do this once you
              have actually submitted. You can re-run the wizard to file an amendment.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setConfirmOpen(false);
                handleMark();
              }}
              disabled={isPending}
            >
              Yes, mark as filed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ── Sub-components ── */

function FieldRow({
  label,
  value,
  highlight,
  big,
  sign,
  isText,
}: {
  label: string;
  value: number | string;
  highlight?: boolean;
  big?: boolean;
  sign?: boolean;
  isText?: boolean;
}) {
  const formatted =
    isText || typeof value === "string"
      ? value
      : sign && typeof value === "number"
        ? value < 0
          ? `(${phpFormat(-value)})`
          : phpFormat(value)
        : phpFormat(value as number);

  return (
    <div className={`flex justify-between py-2 ${highlight ? "border-t border-b font-semibold" : "border-b"}`}>
      <span className={`text-sm ${highlight ? "text-foreground" : "text-muted-foreground"}`}>{label}</span>
      <span className={`${big ? "text-lg" : "text-sm"} ${monoNumber} ${highlight ? "text-foreground" : ""}`}>
        {formatted}
      </span>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wider">{title}</p>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function FormField({
  label,
  value,
  rawValue,
  note,
  highlight,
  onCopy,
}: {
  label: string;
  value: string;
  rawValue?: string;
  note?: string;
  highlight?: boolean;
  onCopy: (v: string, label: string) => void;
}) {
  return (
    <div className={`rounded-md border px-3 py-2 ${highlight ? "border-primary/30 bg-primary/5" : "bg-muted/20"}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground flex-1">{label}</span>
        <div className="flex items-center gap-2">
          <span className={`text-sm font-semibold ${monoNumber}`}>{value}</span>
          <button
            onClick={() => onCopy(rawValue ?? value, label)}
            className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-muted transition-colors"
            title="Copy to clipboard"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {note && <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">{note}</p>}
    </div>
  );
}

function PayChannel({ name, steps, url }: { name: string; steps: string[]; url?: string }) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-sm font-semibold">{name}</span>
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline flex items-center gap-0.5">
            Open <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
      <ol className="space-y-1 ml-4 list-decimal text-xs text-muted-foreground leading-relaxed">
        {steps.map((s, i) => <li key={i}>{s}</li>)}
      </ol>
    </div>
  );
}
