"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/ui/field";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { phpFormat, todayIsoPh } from "@/lib/format";

interface Props {
  filingId: string;
  label: string;
  suggestedAmount: number;
}

export function RecordPaymentForm({ filingId, label, suggestedAmount }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [paymentRef, setPaymentRef] = useState("");
  const [paidAt, setPaidAt] = useState(() => todayIsoPh());
  const [paymentChannel, setPaymentChannel] = useState("MYEG");
  const [amountPaid, setAmountPaid] = useState<string>(suggestedAmount.toFixed(2));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const parsedAmount = parseFloat(amountPaid.replace(/,/g, ""));
  const amountIsOverride =
    Number.isFinite(parsedAmount) && Math.abs(parsedAmount - suggestedAmount) > 0.01;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!paymentRef.trim()) {
      setError("Enter the MyEG transaction ID or BIR PRN.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError("Enter a valid amount paid.");
      return;
    }
    startTransition(async () => {
      const res = await fetch("/api/filings/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filingId,
          paymentRef: paymentRef.trim(),
          paymentChannel,
          paidAt,
          amountPaidPHP: parsedAmount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Save failed.");
        return;
      }
      toast.success(
        amountIsOverride
          ? `Payment recorded for ${label}. Filing total updated to ${phpFormat(parsedAmount)}.`
          : `Payment recorded for ${label}.`
      );
      setDone(true);
      router.refresh();
    });
  }

  if (done) {
    return (
      <Card>
        <CardContent className="py-8 text-center space-y-2 text-sm">
          <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
          <p className="font-semibold">Payment recorded</p>
          <p className="text-xs text-muted-foreground">
            {label} is now marked as paid with reference{" "}
            <code className="text-[11px] bg-muted px-1 py-0.5 rounded">{paymentRef}</code>.
            It will drop off the unpaid-filings list.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="space-y-4 text-sm pt-5">
        <p className="text-xs text-muted-foreground">
          Paste the MyEG transaction ID (or the BIR PRN from the confirmation email) so the app
          marks <strong>{label}</strong> as paid. The app&apos;s suggested amount is{" "}
          <span className="font-mono font-semibold">{phpFormat(suggestedAmount)}</span> — override
          below if BIR computed a different total.
        </p>
        <form onSubmit={onSubmit} className="space-y-3">
          <Field>
            <Label>Payment reference</Label>
            <Input
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder="e.g. MYEG-2026-05-12-00123 or BIR PRN"
              autoFocus
            />
          </Field>
          <Field>
            <Label>Amount paid (₱)</Label>
            <Input
              type="text"
              inputMode="decimal"
              value={amountPaid}
              onChange={(e) => setAmountPaid(e.target.value)}
              placeholder={suggestedAmount.toFixed(2)}
            />
            {amountIsOverride && Number.isFinite(parsedAmount) && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                Override: ₱{parsedAmount.toFixed(2)} ≠ app estimate{" "}
                {phpFormat(suggestedAmount)}. The difference (
                {phpFormat(Math.max(0, parsedAmount - suggestedAmount))}) will be stored as
                compromise so the Filing total matches what you actually paid.
              </p>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Payment channel</Label>
              <select
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={paymentChannel}
                onChange={(e) => setPaymentChannel(e.target.value)}
              >
                <option value="MYEG">MyEG</option>
                <option value="GCASH">GCash</option>
                <option value="MAYA">Maya</option>
                <option value="LANDBANK">LandBank LinkBiz</option>
                <option value="UNIONBANK">UnionBank</option>
                <option value="OVER_THE_COUNTER">Over-the-counter</option>
              </select>
            </div>
            <Field>
              <Label>Paid on</Label>
              <Input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
            </Field>
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2 pt-1">
            <Button type="submit" disabled={isPending} className="flex-1">
              {isPending ? "Saving…" : "Record payment"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
