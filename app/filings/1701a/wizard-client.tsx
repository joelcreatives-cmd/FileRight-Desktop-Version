"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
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
  TrendingDown,
} from "lucide-react";
import { toast } from "sonner";
import { phpFormat, dateLong, monoNumber } from "@/lib/format";

/* ── types ── */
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
  annualGross: number;
  qGross: [number, number, number, number];
  taxableBase: number;
  annualTaxDue: number;
  q1Paid: number;
  q2Paid: number;
  q3Paid: number;
  priorQuarterlyPaid: number;
  totalCwt: number;
  mixedIncome: boolean;
  taxPayable: number;
  overpayment: number;
  noPayment: boolean;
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
};

const STEPS = ["Numbers", "eBIRForms", "Pay", "Confirm"];

/* ── main component ── */
export function WizardClient1701A({ data }: { data: WizardData }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  // High-water mark of visited steps — the step tabs only allow jumping to steps
  // already reached (or the current one), so a user can't skip straight to
  // "Mark as Filed" without seeing the numbers, eBIRForms guide, and payment step.
  const [maxStep, setMaxStep] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [paymentRef, setPaymentRef] = useState("");
  const [trrc, setTrrc] = useState("");
  const [filedAt, setFiledAt] = useState(
    // PH timezone default — see lib/format.ts:todayIsoPh
    () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [isPending, startTransition] = useTransition();
  const [done, setDone] = useState(false);

  // Advance the high-water mark during render (React's recommended alternative to a
  // state-syncing effect) so forward step buttons unlock tabs as the user progresses.
  if (step > maxStep) setMaxStep(step);

  const isLate = (data.deadlineClassified?.daysUntil ?? 0) < 0;
  const dueLabel = data.deadline ? dateLong(data.deadline.effectiveDate) : "N/A";
  const daysUntil = data.deadlineClassified?.daysUntil ?? 0;

  function copyToClipboard(value: string, label: string) {
    navigator.clipboard
      .writeText(value)
      .then(() => toast.success(`${label} copied`));
  }

  function handleMark() {
    startTransition(async () => {
      const res = await fetch("/api/filings/mark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          form: "1701A",
          taxableYear: data.year,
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
      toast.success("Annual filing marked as done!");
      setDone(true);
      router.refresh();
    });
  }

  if (done) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center space-y-4">
        <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
        <h1 className="text-2xl font-semibold">
          1701A TY {data.year} — Filed!
        </h1>
        <p className="text-muted-foreground text-sm">
          The annual return has been recorded. Your dashboard and filings list
          reflect the new status.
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
            Form 1701A — TY {data.year}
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
          Annual Income Tax Return · Jan–Dec {data.year} · Due {dueLabel} ·
          Filed via eBIRForms
        </p>
      </div>

      {/* Already filed notice */}
      {data.alreadyFiled && (
        <div className="rounded-lg border border-emerald-400/40 bg-emerald-50/40 p-4 flex items-start gap-3">
          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-medium text-emerald-700">Already filed</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              TY {data.year} has been marked as {data.alreadyFiled.status}. You
              can re-run this wizard to file an amendment if needed.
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
              {data.penalty.daysLate} days late — estimated total:{" "}
              {phpFormat(data.penalty.totalDue)}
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
            Exact amount confirmed at eBIRForms / RDO submission.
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
              <CardTitle className="text-base">
                Annual tax computation — TY {data.year}
              </CardTitle>
              <CardDescription>
                Pulled from all payments in your Cash Receipt Journal for
                Jan–Dec {data.year}. Verify against your bank statements before
                filing.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-0">
              <FieldRow
                label="Q1 gross receipts (Jan–Mar)"
                value={data.qGross[0]}
              />
              <FieldRow
                label="Q2 gross receipts (Apr–Jun)"
                value={data.qGross[1]}
              />
              <FieldRow
                label="Q3 gross receipts (Jul–Sep)"
                value={data.qGross[2]}
              />
              <FieldRow
                label="Q4 gross receipts (Oct–Dec)"
                value={data.qGross[3]}
              />
              <Separator className="my-2" />
              <FieldRow
                label="Total annual gross receipts"
                value={data.annualGross}
                highlight
              />
              {!data.mixedIncome && (
                <FieldRow
                  label="Less: ₱250,000 annual allowance (8% regime)"
                  value={-250_000}
                  sign
                />
              )}
              {data.mixedIncome && (
                <FieldRow
                  label="₱250k allowance (N/A — mixed-income earner, RR 8-2018)"
                  value={0}
                  isText
                />
              )}
              <FieldRow
                label="Taxable income base (floor 0)"
                value={data.taxableBase}
              />
              <FieldRow label="Income tax rate" value="8%" isText />
              <FieldRow
                label="Annual income tax due (base × 8%)"
                value={data.annualTaxDue}
                highlight
              />
              <Separator className="my-2" />
              <FieldRow
                label={`Less: Q1 TY ${data.year} tax paid`}
                value={-data.q1Paid}
                sign
              />
              <FieldRow
                label={`Less: Q2 TY ${data.year} tax paid`}
                value={-data.q2Paid}
                sign
              />
              <FieldRow
                label={`Less: Q3 TY ${data.year} tax paid`}
                value={-data.q3Paid}
                sign
              />
              {data.totalCwt > 0 && (
                <FieldRow
                  label="Less: Creditable Withholding Tax (sum of 2307s)"
                  value={-data.totalCwt}
                  sign
                />
              )}
              <Separator className="my-2" />
              {data.overpayment > 0 ? (
                <FieldRow
                  label="Overpayment — carry forward or claim refund"
                  value={data.overpayment}
                  highlight
                  big
                />
              ) : (
                <FieldRow
                  label={
                    data.noPayment
                      ? "Tax still due via 1701A (₱0 — no-payment return)"
                      : "Tax still due via 1701A"
                  }
                  value={data.taxPayable}
                  highlight
                  big
                />
              )}
            </CardContent>
          </Card>

          {data.overpayment > 0 && (
            <div className="rounded-lg border border-blue-300/40 bg-blue-50/40 p-3 flex items-start gap-2 text-sm">
              <TrendingDown className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
              <p className="text-muted-foreground text-xs leading-relaxed">
                You overpaid quarterly by {phpFormat(data.overpayment)}. On the
                1701A form, indicate <strong>&ldquo;To be applied to next year&rsquo;s tax&rdquo;</strong>{" "}
                (simplest) or &ldquo;To be refunded&rdquo; (refunds from BIR can take years).
                File the 1701A as a no-payment return — no cash due.
              </p>
            </div>
          )}

          {data.noPayment && data.overpayment === 0 && (
            <div className="rounded-lg border border-blue-300/40 bg-blue-50/40 p-3 flex items-start gap-2 text-sm">
              <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
              <p className="text-muted-foreground text-xs leading-relaxed">
                Quarterly taxes exactly cover the annual liability — no
                additional cash needed. You must still file the 1701A (a
                no-payment return); skipping it incurs a ₱1,000 compromise
                penalty.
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
              <CardTitle className="text-base">
                eBIRForms 1701A — field-by-field guide
              </CardTitle>
              <CardDescription>
                Open eBIRForms, select{" "}
                <strong>BIR Form 1701A (2018 ENCS)</strong>, then fill the
                values below. Click any value to copy it.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Background */}
              <Section title="Part I — Background Information">
                <FormField
                  label="Item 1 — Taxable Year"
                  value={String(data.year)}
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Item 3 — TIN"
                  value={data.profile?.tin ?? "—"}
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Item 4 — RDO Code"
                  value={data.profile?.rdoCode ?? "003"}
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Item 6 — Registered Name"
                  value={data.profile?.fullName ?? "—"}
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Item 9 — Registered Address"
                  value={data.profile?.registeredAddress ?? ""}
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Item 17 — Type of Return"
                  value="1 (Original)"
                  note="Select '1' for Original Return. If amending, select '2'."
                  onCopy={copyToClipboard}
                />
              </Section>

              {/* 8% computation */}
              <Section title="Part II — Computation Under 8% Income Tax Rate">
                <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
                  In eBIRForms 1701A, tick{" "}
                  <strong>
                    &ldquo;8% Income Tax Rate Option&rdquo;
                  </strong>{" "}
                  as the method of computation. The schedule below will appear.
                </p>
                <FormField
                  label="Gross Sales / Revenues from Business / Profession (full year)"
                  value={phpFormat(data.annualGross)}
                  rawValue={data.annualGross.toFixed(0)}
                  onCopy={copyToClipboard}
                  highlight
                />
                <FormField
                  label="Less: ₱250,000 allowance (once per taxable year)"
                  value={data.mixedIncome ? "0.00" : "250000.00"}
                  note={
                    data.mixedIncome
                      ? "Enter ₱0 — the ₱250,000 allowance does NOT apply to mixed-income earners under 8% (RR 8-2018). It is absorbed by the graduated bracket on your compensation income."
                      : "Always ₱250,000 for the 8% rate — it is the annual allowance in lieu of itemized deductions and personal exemption."
                  }
                  onCopy={copyToClipboard}
                />
                <FormField
                  label={
                    data.mixedIncome
                      ? "Taxable Income Base (= Gross — no ₱250k for mixed-income)"
                      : "Taxable Income Base (Gross − ₱250,000, floor 0)"
                  }
                  value={phpFormat(data.taxableBase)}
                  rawValue={data.taxableBase.toFixed(0)}
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Income Tax Rate"
                  value="8%"
                  note="eBIRForms auto-fills this when you choose the 8% option."
                  onCopy={copyToClipboard}
                />
                <FormField
                  label="Annual Income Tax Due (Taxable Base × 8%)"
                  value={phpFormat(data.annualTaxDue)}
                  rawValue={data.annualTaxDue.toFixed(0)}
                  onCopy={copyToClipboard}
                  highlight
                />
              </Section>

              {/* Prior quarterly payments */}
              <Section title="Part III — Tax Credits (Prior Quarterly Payments)">
                <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
                  Enter the taxes paid on each of your quarterly 1701Q returns
                  for TY {data.year}. These reduce the annual tax due.
                </p>
                <FormField
                  label={`1st Quarter (1701Q Q1 TY ${data.year}) tax paid`}
                  value={phpFormat(data.q1Paid)}
                  rawValue={data.q1Paid.toFixed(0)}
                  onCopy={copyToClipboard}
                  note={
                    data.q1Paid === 0
                      ? "₱0 — Q1 was a no-payment return (YTD gross ≤ ₱250,000 at Q1)."
                      : undefined
                  }
                />
                <FormField
                  label={`2nd Quarter (1701Q Q2 TY ${data.year}) tax paid`}
                  value={phpFormat(data.q2Paid)}
                  rawValue={data.q2Paid.toFixed(0)}
                  onCopy={copyToClipboard}
                  note={data.q2Paid === 0 ? "₱0 — Q2 was a no-payment return." : undefined}
                />
                <FormField
                  label={`3rd Quarter (1701Q Q3 TY ${data.year}) tax paid`}
                  value={phpFormat(data.q3Paid)}
                  rawValue={data.q3Paid.toFixed(0)}
                  onCopy={copyToClipboard}
                  note={data.q3Paid === 0 ? "₱0 — Q3 was a no-payment return." : undefined}
                />
                <FormField
                  label="Total Prior Quarterly Payments (Q1 + Q2 + Q3)"
                  value={phpFormat(data.priorQuarterlyPaid)}
                  rawValue={data.priorQuarterlyPaid.toFixed(0)}
                  onCopy={copyToClipboard}
                  highlight
                />
              </Section>

              {/* Net payable */}
              <Section title="Part IV — Net Tax Payable / Overpayment">
                {data.overpayment > 0 ? (
                  <>
                    <FormField
                      label="Overpayment (Annual Tax Due is less than Prior Payments)"
                      value={phpFormat(data.overpayment)}
                      rawValue={data.overpayment.toFixed(0)}
                      onCopy={copyToClipboard}
                      highlight
                    />
                    <div className="rounded-md border border-blue-300/40 bg-blue-50/50 p-3 text-xs text-blue-700 leading-relaxed">
                      On the form: tick{" "}
                      <strong>&ldquo;To be carried over as tax credit&rdquo;</strong> (applies
                      excess to next year&rsquo;s Q1 1701Q — simplest). You may also tick
                      &ldquo;To be refunded&rdquo; but expect a long wait. Carry-over is the
                      practical choice for freelancers.
                    </div>
                  </>
                ) : (
                  <FormField
                    label="Tax Still Due via 1701A (Annual Due − Prior Payments)"
                    value={phpFormat(data.taxPayable)}
                    rawValue={data.taxPayable.toFixed(0)}
                    onCopy={copyToClipboard}
                    highlight
                    note={
                      data.noPayment
                        ? "₱0 — no additional payment required."
                        : undefined
                    }
                  />
                )}
              </Section>

              <div className="rounded-md border border-amber-400/30 bg-amber-50/50 p-3 text-xs text-amber-700 leading-relaxed">
                <strong>After filling:</strong> Click{" "}
                <em>Validate</em> in eBIRForms (checks for blank required
                fields), then <em>Final Copy</em> → <em>Submit</em>. eBIRForms
                sends a Tax Return Receipt Confirmation (TRRC) email — save it.
              </div>
            </CardContent>
          </Card>

          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => setStep(0)}
              className="gap-2"
            >
              <ChevronLeft className="h-4 w-4" /> Back
            </Button>
            <Button
              className="flex-1 gap-2"
              onClick={() => setStep(2)}
            >
              I submitted eBIRForms — proceed to payment{" "}
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 2: Pay ── */}
      {step === 2 && (
        <div className="space-y-4">
          {data.noPayment || data.overpayment > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  No additional payment required
                </CardTitle>
                <CardDescription>
                  {data.overpayment > 0
                    ? `You overpaid quarterly by ${phpFormat(data.overpayment)} — carry it forward to next year. No cash due.`
                    : "Tax payable is ₱0. No payment needed — proceed to Confirm to record the filing."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  eBIRForms will still let you submit a no-payment return. After
                  submission you will receive the TRRC email. Proceed to{" "}
                  <strong>Confirm</strong> to record this in your app.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Pay the remaining annual tax due
                </CardTitle>
                <CardDescription>
                  {phpFormat(data.taxPayable)} due via 1701A.
                  {isLate && data.penalty && (
                    <span className="text-destructive ml-1">
                      (+ ~
                      {phpFormat(data.penalty.totalDue - data.taxPayable)}{" "}
                      estimated penalties)
                    </span>
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <PayChannel
                  name="GCash"
                  steps={[
                    "Open GCash → Pay Bills → Government",
                    'Search "BIR" → select "Bureau of Internal Revenue"',
                    `Enter: Form Series 1700 → Form Type 1701A → TIN ${data.profile?.tin ?? "—"}`,
                    `Amount: ${phpFormat(data.taxPayable)} (or total with penalties if late)`,
                    `Period: ${data.year}01 (YYYYMM — use January of the taxable year)`,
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
                    'Select "Pay Tax" → Form 1701A',
                    "Enter your TIN, taxable year, and amount",
                    "Select your LandBank account or eLink Prepaid card",
                    "Print / save the payment confirmation",
                  ]}
                  url="https://www.linkbizportal.com"
                />
              </CardContent>
            </Card>
          )}

          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => setStep(1)}
              className="gap-2"
            >
              <ChevronLeft className="h-4 w-4" /> Back
            </Button>
            <Button className="flex-1 gap-2" onClick={() => setStep(3)}>
              {data.noPayment || data.overpayment > 0
                ? "Proceed to Confirm"
                : "Payment done — confirm filing"}
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 3: Confirm ── */}
      {step === 3 && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Record the annual filing</CardTitle>
              <CardDescription>
                Save the TRRC email reference and payment confirmation. This
                marks TY {data.year} 1701A as filed.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field>
                <Label>Date filed</Label>
                <Input
                  type="date"
                  value={filedAt}
                  onChange={(e) => setFiledAt(e.target.value)}
                />
              </Field>
              <Field>
                <Label>
                  TRRC / eBIRForms reference number{" "}
                  <span className="text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  placeholder="e.g. 1000000012345678"
                  value={trrc}
                  onChange={(e) => setTrrc(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Found in the Tax Return Receipt Confirmation email from
                  eBIRForms.
                </p>
              </Field>
              {!data.noPayment && data.overpayment === 0 && (
                <Field>
                  <Label>
                    Payment reference / GCash / Maya / LandBank confirmation{" "}
                    <span className="text-muted-foreground">(optional)</span>
                  </Label>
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
                  <span className="font-medium">1701A — TY {data.year} Annual</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Annual gross</span>
                  <span className={`font-semibold ${monoNumber}`}>
                    {phpFormat(data.annualGross)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Annual tax due</span>
                  <span className={monoNumber}>
                    {phpFormat(data.annualTaxDue)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {data.overpayment > 0 ? "Overpayment" : "Tax still due"}
                  </span>
                  <span
                    className={`font-semibold ${monoNumber} ${data.overpayment > 0 ? "text-emerald-600" : ""}`}
                  >
                    {phpFormat(
                      data.overpayment > 0 ? data.overpayment : data.taxPayable
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Deadline</span>
                  <span>
                    {dueLabel}{" "}
                    {isLate && (
                      <span className="text-destructive text-xs ml-1">
                        (late)
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => setStep(2)}
              className="gap-2"
            >
              <ChevronLeft className="h-4 w-4" /> Back
            </Button>
            <Button
              className="flex-1"
              onClick={() => setConfirmOpen(true)}
              disabled={isPending}
            >
              {isPending ? "Saving…" : `Mark 1701A TY ${data.year} as Filed`}
            </Button>
          </div>
        </div>
      )}

      {/* Confirm before recording the filing — this changes compliance state and
          is only reversible by re-running the wizard to file an amendment. */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark 1701A TY {data.year} as filed?</DialogTitle>
            <DialogDescription>
              This records the annual return as filed in FileRight (it does not submit
              to BIR — file and pay via eBIRForms first). Only do this once you have
              actually submitted. You can re-run the wizard to file an amendment.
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
    <div
      className={`flex justify-between py-2 ${highlight ? "border-t border-b font-semibold" : "border-b"}`}
    >
      <span
        className={`text-sm ${highlight ? "text-foreground" : "text-muted-foreground"}`}
      >
        {label}
      </span>
      <span
        className={`${big ? "text-lg" : "text-sm"} ${monoNumber} ${highlight ? "text-foreground" : ""}`}
      >
        {formatted}
      </span>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wider">
        {title}
      </p>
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
    <div
      className={`rounded-md border px-3 py-2 ${highlight ? "border-primary/30 bg-primary/5" : "bg-muted/20"}`}
    >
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
      {note && (
        <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
          {note}
        </p>
      )}
    </div>
  );
}

function PayChannel({
  name,
  steps,
  url,
}: {
  name: string;
  steps: string[];
  url?: string;
}) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-sm font-semibold">{name}</span>
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary hover:underline flex items-center gap-0.5"
          >
            Open <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
      <ol className="space-y-1 ml-4 list-decimal text-xs text-muted-foreground leading-relaxed">
        {steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
    </div>
  );
}
