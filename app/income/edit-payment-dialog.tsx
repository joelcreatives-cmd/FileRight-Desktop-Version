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
} from "@/components/ui/select";
import { updatePayment, lookupBspRate } from "./actions";
import { dateIso, phpFormat } from "@/lib/format";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";

const CURRENCIES = [
  { code: "PHP", label: "PHP — Philippine Peso" },
  { code: "USD", label: "USD — US Dollar" },
  { code: "GBP", label: "GBP — British Pound" },
  { code: "EUR", label: "EUR — Euro" },
];

function parseAmount(v: string): number | string {
  const n = parseFloat(v.replace(/,/g, ""));
  return isNaN(n) ? v : n;
}

const schema = z.object({
  receivedAt: z.string().min(1, "Date required"),
  clientId: z.string().min(1, "Select a client"),
  grossForeign: z
    .string()
    .min(1, "Enter amount")
    .transform(parseAmount)
    .pipe(z.number({ error: "Enter amount" }).positive("Must be positive")),
  currency: z.string().min(1),
  fxRate: z
    .string()
    .min(1, "Enter FX rate")
    .transform(parseAmount)
    .pipe(z.number({ error: "Enter FX rate" }).positive()),
  notes: z.string().optional(),
});

type FormValues = z.input<typeof schema>;
type OutputValues = z.output<typeof schema>;

export type EditablePayment = {
  id: string;
  receivedAt: Date | string;
  clientId: string;
  currency: string;
  grossForeign: number;
  fxRate: number;
  notes: string | null;
};

type Client = {
  id: string;
  name: string;
  country: string;
  defaultCurrency: string;
};

export function EditPaymentDialog({
  payment,
  clients,
  open,
  onOpenChange,
}: {
  payment: EditablePayment;
  clients: Client[];
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [lookingUpRate, setLookingUpRate] = useState(false);

  const receivedAtStr =
    typeof payment.receivedAt === "string"
      ? payment.receivedAt.slice(0, 10)
      : dateIso(payment.receivedAt as Date);

  const form = useForm<FormValues, unknown, OutputValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      receivedAt: receivedAtStr,
      clientId: payment.clientId,
      grossForeign: String(payment.grossForeign),
      currency: payment.currency,
      fxRate: String(payment.fxRate),
      notes: payment.notes ?? "",
    },
  });

  const rawForeign = form.watch("grossForeign");
  const rawRate = form.watch("fxRate");
  const watchedCurrency = form.watch("currency");

  const parsedForeign = parseFloat(String(rawForeign).replace(/,/g, ""));
  const parsedRate = parseFloat(String(rawRate).replace(/,/g, ""));
  const grossPHP =
    !isNaN(parsedForeign) &&
    parsedForeign > 0 &&
    !isNaN(parsedRate) &&
    parsedRate > 0 &&
    watchedCurrency !== "PHP"
      ? Math.round(parsedForeign * parsedRate * 100) / 100
      : null;

  const selectedClient = clients.find((c) => c.id === form.watch("clientId"));

  async function handleLookupRate() {
    const date = form.getValues("receivedAt");
    const currency = form.getValues("currency");
    if (!date || currency === "PHP") return;
    setLookingUpRate(true);
    try {
      const rate = await lookupBspRate(date, currency);
      if (rate !== null) {
        form.setValue("fxRate", String(rate));
        toast.success(`BSP rate fetched: 1 ${currency} = ₱${rate}`);
      } else {
        toast.info("Could not auto-fetch rate. Opening BSP website…");
        window.open("https://www.bsp.gov.ph/statistics/bbe/refrate.asp", "_blank");
      }
    } finally {
      setLookingUpRate(false);
    }
  }

  function onSubmit(values: OutputValues) {
    startTransition(async () => {
      try {
        await updatePayment(payment.id, {
          ...values,
          fxRateSource:
            values.currency === "PHP" ? "SERVICE_INVOICE" : "MANUAL",
        });
        toast.success("Payment updated.");
        onOpenChange(false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        form.setError("root", { message: msg });
        toast.error(msg);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Payment</DialogTitle>
          <DialogDescription>
            Update the payment details. The PHP gross recalculates from the
            amount × FX rate.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-4 mt-2"
        >
          {/* Date */}
          <Field>
            <Label>Date received (bank credit date)</Label>
            <Input type="date" {...form.register("receivedAt")} />
            {form.formState.errors.receivedAt && (
              <p className="text-xs text-destructive">
                {form.formState.errors.receivedAt.message}
              </p>
            )}
          </Field>

          {/* Client */}
          <Field>
            <Label>Client</Label>
            <Controller
              control={form.control}
              name="clientId"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(v) => field.onChange(v as string)}
                >
                  <SelectTrigger>
                    {selectedClient ? (
                      <span className="truncate">
                        {selectedClient.name}
                        <span className="ml-1.5 text-muted-foreground text-xs">
                          ({selectedClient.country})
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        Select client…
                      </span>
                    )}
                  </SelectTrigger>
                  <SelectContent>
                    {clients.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} ({c.country})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {form.formState.errors.clientId && (
              <p className="text-xs text-destructive">
                {form.formState.errors.clientId.message}
              </p>
            )}
          </Field>

          {/* Amount + Currency */}
          <div className="grid grid-cols-3 gap-2">
            <Field className="col-span-2">
              <Label>Amount received</Label>
              <Input
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                {...form.register("grossForeign")}
              />
              {form.formState.errors.grossForeign && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.grossForeign.message}
                </p>
              )}
            </Field>
            <Field>
              <Label>Currency</Label>
              <Controller
                control={form.control}
                name="currency"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(v) => {
                      field.onChange(v as string);
                      if (v === "PHP") form.setValue("fxRate", "1");
                    }}
                  >
                    <SelectTrigger>
                      <span>{field.value || "PHP"}</span>
                    </SelectTrigger>
                    <SelectContent>
                      {CURRENCIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          </div>

          {/* BSP FX rate — only for non-PHP */}
          {watchedCurrency !== "PHP" && (
            <Field>
              <div className="flex items-center justify-between">
                <Label>BSP reference rate (1 {watchedCurrency} = ₱X)</Label>
                <button
                  type="button"
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition"
                  onClick={handleLookupRate}
                  disabled={lookingUpRate}
                >
                  <RefreshCw
                    className={`h-3 w-3 ${lookingUpRate ? "animate-spin" : ""}`}
                  />
                  {lookingUpRate ? "Looking up…" : "Lookup BSP rate"}
                </button>
              </div>
              <Input
                type="text"
                inputMode="decimal"
                placeholder="e.g. 57.50"
                {...form.register("fxRate")}
              />
              {form.formState.errors.fxRate && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.fxRate.message}
                </p>
              )}
              {grossPHP != null && (
                <p className="text-xs text-muted-foreground">
                  = {phpFormat(grossPHP)} PHP gross
                </p>
              )}
            </Field>
          )}

          {/* Notes */}
          <Field>
            <Label>
              Notes{" "}
              <span className="text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              rows={2}
              {...form.register("notes")}
              placeholder="Wise transfer ref, project name, etc."
            />
          </Field>

          {form.formState.errors.root && (
            <p className="text-xs text-destructive">
              {form.formState.errors.root.message}
            </p>
          )}

          <div className="flex gap-2 pt-2">
            <Button type="submit" disabled={isPending} className="flex-1">
              {isPending ? "Saving…" : "Save Changes"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
