"use client";

import { useState, useTransition } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { addExpense } from "./actions";
import { EXPENSE_CATEGORIES } from "@/lib/categories";
import { todayIsoPh } from "@/lib/format";
import { Plus } from "lucide-react";
import { toast } from "sonner";

const schema = z.object({
  occurredAt: z.string().min(1, "Date required"),
  payee: z.string().min(1, "Payee required"),
  payeeAddress: z.string().optional(),
  payeeTin: z.string().optional(),
  category: z.string().min(1, "Select a category"),
  description: z.string().optional(),
  amountPHP: z.number({ error: "Enter amount" }).positive(),
  orInvoiceNo: z.string().optional(),
  notes: z.string().optional(),
});

type FormValues = z.infer<typeof schema>;

export function AddExpenseDialog() {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      occurredAt: todayIsoPh(),
      payee: "",
      payeeAddress: "",
      payeeTin: "",
      category: "",
      description: "",
      amountPHP: undefined as unknown as number,
      orInvoiceNo: "",
      notes: "",
    },
  });

  function onSubmit(values: FormValues) {
    startTransition(async () => {
      try {
        await addExpense(values);
        toast.success("Expense logged.");
        setOpen(false);
        form.reset({ occurredAt: todayIsoPh(), amountPHP: undefined as unknown as number });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        form.setError("root", { message: msg });
        toast.error(msg);
      }
    });
  }

  return (
    <>
      <Button size="sm" className="gap-2" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Add Expense
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Expense</DialogTitle>
            <DialogDescription>
              For bookkeeping only — expenses are not deductible under the 8% regime.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-2">
            <Field>
              <Label>Date</Label>
              <Input type="date" {...form.register("occurredAt")} />
            </Field>

            <Field>
              <Label>Payee</Label>
              <Input {...form.register("payee")} placeholder="Vendor / supplier name" />
              {form.formState.errors.payee && (
                <p className="text-xs text-destructive">{form.formState.errors.payee.message}</p>
              )}
            </Field>

            <div className="grid grid-cols-2 gap-2">
              <Field>
                <Label>Payee TIN <span className="text-muted-foreground">(optional)</span></Label>
                <Input {...form.register("payeeTin")} placeholder="000-000-000-00000" />
              </Field>
              <Field>
                <Label>OR / Invoice No. <span className="text-muted-foreground">(optional)</span></Label>
                <Input {...form.register("orInvoiceNo")} placeholder="e.g. 0390" />
              </Field>
            </div>

            <Field>
              <Label>Category</Label>
              <Controller
                control={form.control}
                name="category"
                render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {EXPENSE_CATEGORIES.map(([val, label]) => (
                        <SelectItem key={val} value={val}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {form.formState.errors.category && (
                <p className="text-xs text-destructive">{form.formState.errors.category.message}</p>
              )}
            </Field>

            <Field>
              <Label>Description <span className="text-muted-foreground">(optional)</span></Label>
              <Input {...form.register("description")} placeholder="Brief description" />
            </Field>

            <Field>
              <Label>Amount (PHP)</Label>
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

            <Field>
              <Label>Payee address <span className="text-muted-foreground">(optional)</span></Label>
              <Textarea rows={2} {...form.register("payeeAddress")} placeholder="For Cash Disbursement Journal" />
            </Field>

            {form.formState.errors.root && (
              <p className="text-xs text-destructive">{form.formState.errors.root.message}</p>
            )}

            <div className="flex gap-2 pt-2">
              <Button type="submit" disabled={isPending} className="flex-1">
                {isPending ? "Saving…" : "Save Expense"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
