"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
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
import { issueInvoice } from "./actions";
import { todayIsoPh, phpFormat } from "@/lib/format";
import { Plus, Copy, Check, Info } from "lucide-react";

const schema = z.object({
  issuedAt: z.string().min(1, "Date required"),
  clientId: z.string().min(1, "Select a client"),
  description: z.string().min(1, "Description required"),
  amountPHP: z.number({ error: "Enter a valid amount" }).positive(),
  notes: z.string().optional(),
});

type FormValues = z.infer<typeof schema>;

type Client = { id: string; name: string; country: string };

export function IssueInvoiceDialog({
  nextSerial,
  clients,
}: {
  nextSerial: string;
  clients: Client[];
}) {
  const [open, setOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [confirmedData, setConfirmedData] = useState<(FormValues & { serial: string; clientName: string }) | null>(null);
  const [isPending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      issuedAt: todayIsoPh(),
      clientId: "",
      description: "Web development services",
      amountPHP: undefined as unknown as number,
      notes: "",
    },
  });

  function onSubmit(values: FormValues) {
    const client = clients.find((c) => c.id === values.clientId);
    startTransition(async () => {
      try {
        await issueInvoice({ serial: nextSerial, ...values });
        setConfirmedData({ ...values, serial: nextSerial, clientName: client?.name ?? "" });
        setSubmitted(true);
      } catch (err) {
        form.setError("root", { message: err instanceof Error ? err.message : String(err) });
      }
    });
  }

  function handleClose() {
    setOpen(false);
    setSubmitted(false);
    setConfirmedData(null);
    form.reset({
      issuedAt: todayIsoPh(),
      clientId: "",
      description: "Web development services",
      amountPHP: undefined as unknown as number,
      notes: "",
    });
  }

  const bookletNo = Math.ceil(parseInt(nextSerial, 10) / 50);

  return (
    <>
      <Button size="sm" className="gap-2" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Issue Invoice
      </Button>
      <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose(); }}>
        <DialogContent className="sm:max-w-md">
          {!submitted ? (
            <>
              <DialogHeader>
                <DialogTitle>Issue Invoice {nextSerial}</DialogTitle>
                <DialogDescription>
                  Booklet {bookletNo} · Serial {nextSerial} · Non-VAT Service Invoice
                </DialogDescription>
              </DialogHeader>
              <div className="rounded-md border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40 px-3 py-2.5 mt-2">
                <div className="flex gap-2 items-start">
                  <Info className="h-3.5 w-3.5 text-blue-500 mt-0.5 shrink-0" />
                  <div className="text-xs text-blue-700 dark:text-blue-300 space-y-1">
                    <p className="font-medium">Fill this when money arrives in your bank — not when you send your custom invoice to the client.</p>
                    <p className="text-blue-600 dark:text-blue-400">Date = date PHP was credited to your account · Amount = PHP you received</p>
                  </div>
                </div>
              </div>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-3">
                <Field>
                  <Label>Date Issued <span className="text-muted-foreground font-normal">(date PHP arrived in your bank)</span></Label>
                  <Input type="date" {...form.register("issuedAt")} />
                  {form.formState.errors.issuedAt && (
                    <p className="text-xs text-destructive">{form.formState.errors.issuedAt.message}</p>
                  )}
                </Field>

                <Field>
                  <Label>Client</Label>
                  <Select onValueChange={(v) => form.setValue("clientId", v as string, { shouldValidate: true })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select client" />
                    </SelectTrigger>
                    <SelectContent>
                      {clients.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} <span className="text-muted-foreground ml-1">({c.country})</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {form.formState.errors.clientId && (
                    <p className="text-xs text-destructive">{form.formState.errors.clientId.message}</p>
                  )}
                </Field>

                <Field>
                  <Label>Description</Label>
                  <Input {...form.register("description")} placeholder="Web development services" />
                  {form.formState.errors.description && (
                    <p className="text-xs text-destructive">{form.formState.errors.description.message}</p>
                  )}
                </Field>

                <Field>
                  <Label>Amount (PHP) <span className="text-muted-foreground font-normal">(PHP received in your bank)</span></Label>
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
                  <Label>Notes <span className="text-muted-foreground">(optional)</span></Label>
                  <Textarea rows={2} {...form.register("notes")} placeholder="Any additional notes" />
                </Field>

                {form.formState.errors.root && (
                  <p className="text-xs text-destructive">{form.formState.errors.root.message}</p>
                )}

                <div className="flex gap-2 pt-2">
                  <Button type="submit" disabled={isPending} className="flex-1">
                    {isPending ? "Issuing…" : "Issue Invoice"}
                  </Button>
                  <Button type="button" variant="outline" onClick={handleClose}>
                    Cancel
                  </Button>
                </div>
              </form>
            </>
          ) : confirmedData ? (
            <WriteGuide
              data={confirmedData}
              onDone={handleClose}
              copied={copied}
              onCopy={() => {
                const text = buildBookText(confirmedData);
                navigator.clipboard.writeText(text);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function buildBookText(data: { serial: string; issuedAt: string; clientName: string; description: string; amountPHP: number }) {
  return [
    `Invoice No.: ${data.serial}`,
    `Date: ${data.issuedAt}`,
    `Client: ${data.clientName}`,
    `Description: ${data.description}`,
    `Amount: ${phpFormat(data.amountPHP)}`,
    `"Non-VAT registered | 8% Income Tax Rate"`,
  ].join("\n");
}

function WriteGuide({
  data,
  onDone,
  copied,
  onCopy,
}: {
  data: { serial: string; issuedAt: string; clientName: string; description: string; amountPHP: number };
  onDone: () => void;
  copied: boolean;
  onCopy: () => void;
}) {
  const rows: [string, string][] = [
    ["Invoice No.", data.serial],
    ["Date", data.issuedAt],
    ["Client / Payor", data.clientName],
    ["Address", "— (enter client address)"],
    ["TIN", "N/A — Foreign Client"],
    ["Description", data.description],
    ["Amount (PHP)", phpFormat(data.amountPHP)],
    ["Note on invoice", "Non-VAT registered | 8% Income Tax Rate"],
  ];

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-green-600">Invoice {data.serial} issued</DialogTitle>
        <DialogDescription>
          Write the following into your physical bound invoice book.
        </DialogDescription>
      </DialogHeader>
      <div className="mt-3 space-y-2 rounded-md border p-4 bg-muted/40 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <span className="w-36 shrink-0 text-muted-foreground">{label}</span>
            <span className="font-medium">{value}</span>
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-2">
        <Button variant="outline" size="sm" className="gap-1.5" onClick={onCopy}>
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy text"}
        </Button>
        <Button className="flex-1" onClick={onDone}>
          Done
        </Button>
      </div>
    </>
  );
}
