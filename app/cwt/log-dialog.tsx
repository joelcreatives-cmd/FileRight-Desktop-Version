"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, Controller, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod/v4";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { todayIsoPh } from "@/lib/format";

const ATC_OPTIONS: Array<{ value: string; label: string; rate: number }> = [
  { value: "WI010", label: "WI010 — Professional fees (5%)", rate: 0.05 },
  { value: "WI011", label: "WI011 — Professional fees (10%)", rate: 0.10 },
  { value: "WI100", label: "WI100 — Income payments to contractors (2%)", rate: 0.02 },
  { value: "WI160", label: "WI160 — Income payments to certain agents (10%)", rate: 0.10 },
  { value: "WC010", label: "WC010 — Professional fees, corporation (5%)", rate: 0.05 },
  { value: "WC011", label: "WC011 — Professional fees, corporation (10%)", rate: 0.10 },
  { value: "OTHER", label: "Other ATC", rate: 0 },
];

const schema = z.object({
  payorName: z.string().min(1, "Payor name required"),
  payorTin: z.string().min(1, "TIN required"),
  payorAddress: z.string().optional(),
  periodFrom: z.string().min(1, "Period start required"),
  periodTo: z.string().min(1, "Period end required"),
  atc: z.string().min(1, "ATC required"),
  incomePaymentPHP: z.number({ error: "Enter income amount" }).nonnegative(),
  taxWithheldPHP: z.number({ error: "Enter tax withheld" }).nonnegative(),
  certificateRef: z.string().optional(),
  receivedAt: z.string().optional(),
  clientId: z.string().optional(),
  notes: z.string().optional(),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  clients: Array<{ id: string; name: string }>;
}

export function LogCertificateButton({ clients }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" className="gap-2" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Log Certificate
      </Button>
      <LogCertificateDialog open={open} onOpenChange={setOpen} clients={clients} />
    </>
  );
}

function LogCertificateDialog({
  open,
  onOpenChange,
  clients,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  clients: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const todayPhIso = todayIsoPh();

  // Default to current quarter
  const todayMonth = Number(todayPhIso.slice(5, 7));
  const todayYear = Number(todayPhIso.slice(0, 4));
  const qIdx = Math.floor((todayMonth - 1) / 3);
  const qStart = new Date(Date.UTC(todayYear, qIdx * 3, 1)).toISOString().slice(0, 10);
  const qEnd = new Date(Date.UTC(todayYear, qIdx * 3 + 3, 0)).toISOString().slice(0, 10);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      payorName: "",
      payorTin: "",
      payorAddress: "",
      periodFrom: qStart,
      periodTo: qEnd,
      atc: "WI010",
      incomePaymentPHP: undefined as unknown as number,
      taxWithheldPHP: undefined as unknown as number,
      certificateRef: "",
      receivedAt: todayPhIso,
      clientId: "",
      notes: "",
    },
  });

  const atc = useWatch({ control: form.control, name: "atc" });
  const incomePayment = useWatch({ control: form.control, name: "incomePaymentPHP" });
  const selectedAtc = ATC_OPTIONS.find((a) => a.value === atc);

  // Auto-suggest withheld amount based on ATC rate
  function handleIncomeChange(v: string) {
    const num = parseFloat(v);
    form.setValue("incomePaymentPHP", isNaN(num) ? 0 : num);
    if (selectedAtc && selectedAtc.rate > 0 && !isNaN(num)) {
      form.setValue("taxWithheldPHP", Math.round(num * selectedAtc.rate * 100) / 100);
    }
  }

  function onSubmit(values: FormValues) {
    const payload = {
      ...values,
      clientId: values.clientId || undefined,
    };
    startTransition(async () => {
      const res = await fetch("/api/cwt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        form.setError("root", { message: data.error ?? "Save failed." });
        return;
      }
      toast.success("Certificate logged.");
      router.refresh();
      onOpenChange(false);
      form.reset();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Log 2307 Certificate</DialogTitle>
          <DialogDescription>
            Record a BIR Form 2307 issued by a client/payor. The withheld amount will
            be credited against your next 1701Q.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-2">
          {/* Payor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field>
              <Label>Payor name</Label>
              <Input {...form.register("payorName")} placeholder="e.g. Acme Corp." />
            </Field>
            <Field>
              <Label>Payor TIN</Label>
              <Input {...form.register("payorTin")} placeholder="000-000-000-000" />
            </Field>
          </div>

          {/* Link to existing client (optional) */}
          <Field>
            <Label>Link to existing client <span className="text-muted-foreground">(optional)</span></Label>
            <Controller
              control={form.control}
              name="clientId"
              render={({ field }) => (
                <Select
                  value={field.value || "_none"}
                  onValueChange={(v) => field.onChange(v === "_none" ? "" : v ?? "")}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="No link" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none">No link</SelectItem>
                    {clients.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          {/* Period */}
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label>Period from</Label>
              <Input type="date" {...form.register("periodFrom")} />
            </Field>
            <Field>
              <Label>Period to</Label>
              <Input type="date" {...form.register("periodTo")} />
            </Field>
          </div>

          {/* ATC + amounts */}
          <Field>
            <Label>ATC (Alphanumeric Tax Code)</Label>
            <Controller
              control={form.control}
              name="atc"
              render={({ field }) => (
                <Select value={field.value} onValueChange={(v) => field.onChange(v ?? "WI010")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ATC_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label>Income payment (₱)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={incomePayment != null && !isNaN(incomePayment) ? String(incomePayment) : ""}
                onChange={(e) => handleIncomeChange(e.target.value)}
                placeholder="0.00"
              />
            </Field>
            <Field>
              <Label>Tax withheld (₱)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                {...form.register("taxWithheldPHP", { valueAsNumber: true })}
                placeholder="0.00"
              />
              {selectedAtc && selectedAtc.rate > 0 && (
                <p className="text-[10px] text-muted-foreground">
                  At {(selectedAtc.rate * 100).toFixed(0)}% rate (auto-filled from income)
                </p>
              )}
            </Field>
          </div>

          {/* Ref + received */}
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label>Certificate ref <span className="text-muted-foreground">(optional)</span></Label>
              <Input {...form.register("certificateRef")} placeholder="e.g. 2307-2025-Q1-001" />
            </Field>
            <Field>
              <Label>Received on <span className="text-muted-foreground">(optional)</span></Label>
              <Input type="date" {...form.register("receivedAt")} />
            </Field>
          </div>

          <Field>
            <Label>Notes <span className="text-muted-foreground">(optional)</span></Label>
            <Textarea
              rows={2}
              {...form.register("notes")}
              placeholder="e.g. delivered via email on Mar 28"
            />
          </Field>

          {form.formState.errors.root && (
            <p className="text-xs text-destructive">{form.formState.errors.root.message}</p>
          )}

          <div className="flex gap-2 pt-1">
            <Button type="submit" disabled={isPending} className="flex-1">
              {isPending ? "Saving…" : "Save Certificate"}
            </Button>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
