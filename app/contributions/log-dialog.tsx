"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, Controller } from "react-hook-form";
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

const schema = z.object({
  program: z.enum(["SSS", "PHILHEALTH", "PAGIBIG"]),
  periodYear: z.number().int().min(2020).max(2040),
  periodMonth: z.number().int().min(1).max(12),
  amountPHP: z.number({ error: "Enter amount" }).positive(),
  msc: z.number().optional(),
  paidAt: z.string().min(1, "Enter payment date"),
  paymentRef: z.string().optional(),
  prn: z.string().optional(),
  status: z.enum(["upcoming", "paid", "overdue"]),
});

type FormValues = z.infer<typeof schema>;

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  defaultProgram?: "SSS" | "PHILHEALTH" | "PAGIBIG";
}

export function LogContributionDialog({ open, onOpenChange, defaultProgram }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Evaluate "today" inside the component so the defaults pick up the right
  // PH-time value at dialog-open, not at module-load.
  const todayPhIso = todayIsoPh();
  const todayYear = Number(todayPhIso.slice(0, 4));
  const todayMonth = Number(todayPhIso.slice(5, 7));

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      program: defaultProgram ?? "SSS",
      periodYear: todayYear,
      periodMonth: todayMonth,
      amountPHP: undefined as unknown as number,
      msc: undefined,
      paidAt: todayPhIso,
      paymentRef: "",
      prn: "",
      status: "paid",
    },
  });

  const program = form.watch("program");

  function onSubmit(values: FormValues) {
    startTransition(async () => {
      const res = await fetch("/api/contributions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) {
        form.setError("root", { message: data.error ?? "Save failed." });
        return;
      }
      toast.success("Contribution logged.");
      router.refresh();
      onOpenChange(false);
      form.reset();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Log Contribution</DialogTitle>
          <DialogDescription>
            Record an SSS, PhilHealth, or Pag-IBIG payment.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-2">
          {/* Program */}
          <Field>
            <Label>Program</Label>
            <Controller
              control={form.control}
              name="program"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SSS">SSS</SelectItem>
                    <SelectItem value="PHILHEALTH">PhilHealth</SelectItem>
                    <SelectItem value="PAGIBIG">Pag-IBIG</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          {/* Period */}
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label>Period year</Label>
              <Input
                type="number"
                min={2020}
                max={2040}
                {...form.register("periodYear", { valueAsNumber: true })}
              />
            </Field>
            <Field>
              <Label>Period month</Label>
              <Controller
                control={form.control}
                name="periodMonth"
                render={({ field }) => (
                  <Select value={String(field.value)} onValueChange={(v) => field.onChange(Number(v))}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTHS.map((m, i) => (
                        <SelectItem key={i + 1} value={String(i + 1)}>{m}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          </div>

          {/* Amount + MSC */}
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label>Amount paid (PHP)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                {...form.register("amountPHP", { valueAsNumber: true })}
              />
              {form.formState.errors.amountPHP && (
                <p className="text-xs text-destructive">{form.formState.errors.amountPHP.message}</p>
              )}
            </Field>
            {program === "SSS" && (
              <Field>
                <Label>MSC <span className="text-muted-foreground">(optional)</span></Label>
                <Input
                  type="number"
                  step="500"
                  min="4000"
                  max="30000"
                  placeholder="e.g. 20000"
                  {...form.register("msc", { setValueAs: (v: string) => v === "" ? undefined : Number(v) })}
                />
              </Field>
            )}
          </div>

          {/* Status */}
          <Field>
            <Label>Status</Label>
            <Controller
              control={form.control}
              name="status"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="upcoming">Upcoming</SelectItem>
                    <SelectItem value="overdue">Overdue</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          {/* Payment details */}
          <Field>
            <Label>Date paid</Label>
            <Input type="date" {...form.register("paidAt")} />
            {form.formState.errors.paidAt && (
              <p className="text-xs text-destructive">{form.formState.errors.paidAt.message}</p>
            )}
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field>
              <Label>PRN <span className="text-muted-foreground">(optional)</span></Label>
              <Input {...form.register("prn")} placeholder="Payment Reference No." />
            </Field>
            <Field>
              <Label>Confirmation ref. <span className="text-muted-foreground">(optional)</span></Label>
              <Input {...form.register("paymentRef")} placeholder="e.g. GCash ref" />
            </Field>
          </div>

          {form.formState.errors.root && (
            <p className="text-xs text-destructive">{form.formState.errors.root.message}</p>
          )}

          <div className="flex gap-2 pt-1">
            <Button type="submit" disabled={isPending} className="flex-1">
              {isPending ? "Saving…" : "Save Contribution"}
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

export function LogContributionButton({ defaultProgram }: { defaultProgram?: "SSS" | "PHILHEALTH" | "PAGIBIG" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" className="gap-2" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Log Payment
      </Button>
      <LogContributionDialog open={open} onOpenChange={setOpen} defaultProgram={defaultProgram} />
    </>
  );
}
