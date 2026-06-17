"use client";

import { useState, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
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
import { Upload, Plus, Info } from "lucide-react";
import { toast } from "sonner";
import { phpFormat } from "@/lib/format";
import { VAULT_DOC_TYPES } from "@/lib/vault-types";

interface IssuedInvoice {
  serial: string;
  amountPHP: number | null;
  clientName: string | null;
  issuedAt: string | null; // ISO date string
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  defaultType?: string;
}

export function VaultUploadDialog({ open, onOpenChange, defaultType }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();
  const [type, setType] = useState(defaultType ?? "");
  const [issuedAt, setIssuedAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Service Invoice specific
  const [invoiceSerial, setInvoiceSerial] = useState("");
  const [unpaidInvoices, setUnpaidInvoices] = useState<IssuedInvoice[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);

  const isServiceInvoice = type === "SERVICE_INVOICE";

  // Drive unpaid-invoice loading off the type-change event rather than an effect
  // so we don't trigger a cascading render after the type state settles.
  function handleTypeChange(v: string | null) {
    const next = v ?? "";
    setType(next);
    if (next !== "SERVICE_INVOICE") {
      setInvoiceSerial("");
      return;
    }
    setLoadingInvoices(true);
    fetch("/api/invoices/unpaid")
      .then((r) => r.json())
      .then((data: IssuedInvoice[]) => setUnpaidInvoices(data))
      .catch(() => setUnpaidInvoices([]))
      .finally(() => setLoadingInvoices(false));
  }

  const selectedInvoice = unpaidInvoices.find((i) => i.serial === invoiceSerial) ?? null;

  function reset() {
    setType(defaultType ?? "");
    setIssuedAt("");
    setExpiresAt("");
    setNotes("");
    setError(null);
    setInvoiceSerial("");
    if (fileRef.current) fileRef.current.value = "";
  }

  function handleOpenChange(v: boolean) {
    if (!v) reset();
    onOpenChange(v);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) { setError("Select a file to upload."); return; }
    if (!type) { setError("Select a document type."); return; }
    if (isServiceInvoice && !invoiceSerial) {
      setError("Select which serial this invoice is for.");
      return;
    }

    const fd = new FormData();
    fd.append("file", file);
    fd.append("type", type);
    if (notes) fd.append("notes", notes);
    if (issuedAt) fd.append("issuedAt", issuedAt);
    if (expiresAt) fd.append("expiresAt", expiresAt);
    if (isServiceInvoice && invoiceSerial) fd.append("invoiceSerial", invoiceSerial);

    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/vault/upload", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) {
          if (res.status === 409) {
            setError("This exact file is already in the vault.");
          } else {
            setError(data.error ?? "Upload failed.");
          }
          return;
        }
        if (isServiceInvoice && data.paymentLogged) {
          toast.success(`Invoice ${invoiceSerial} uploaded and payment logged.`);
        } else {
          toast.success(`${file.name} saved to vault.`);
        }
        router.refresh();
        handleOpenChange(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Upload failed.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload to Vault</DialogTitle>
          <DialogDescription>
            Documents stored here serve as your audit-defense binder at RDO 003.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <Field>
            <Label>Document type</Label>
            <Select value={type} onValueChange={handleTypeChange}>
              <SelectTrigger>
                <SelectValue placeholder="Select type…" />
              </SelectTrigger>
              <SelectContent>
                {VAULT_DOC_TYPES.map(([val, label]) => (
                  <SelectItem key={val} value={val}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          {/* Service Invoice: serial picker + auto-payment info */}
          {isServiceInvoice && (
            <div className="space-y-3">
              <div className="rounded-md border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40 px-3 py-2.5">
                <div className="flex gap-2 items-start">
                  <Info className="h-3.5 w-3.5 text-blue-500 mt-0.5 shrink-0" />
                  <p className="text-xs text-blue-700 dark:text-blue-300">
                    Uploading a filled service invoice means you were paid. The app will automatically log the payment for you.
                  </p>
                </div>
              </div>
              <Field>
                <Label>Which serial is this invoice?</Label>
                <Select
                  value={invoiceSerial}
                  onValueChange={(v) => setInvoiceSerial(v ?? "")}
                  disabled={loadingInvoices}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={loadingInvoices ? "Loading…" : "Select serial…"} />
                  </SelectTrigger>
                  <SelectContent>
                    {unpaidInvoices.map((inv) => (
                      <SelectItem key={inv.serial} value={inv.serial}>
                        {inv.serial} — {inv.clientName ?? "Unknown client"}
                        {inv.amountPHP != null ? ` · ${phpFormat(inv.amountPHP)}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {selectedInvoice && (
                <div className="rounded-md bg-muted px-3 py-2 text-xs space-y-0.5">
                  <p className="text-muted-foreground">Payment that will be auto-logged:</p>
                  <p><span className="font-medium">Serial:</span> {selectedInvoice.serial}</p>
                  {selectedInvoice.clientName && <p><span className="font-medium">Client:</span> {selectedInvoice.clientName}</p>}
                  {selectedInvoice.amountPHP != null && <p><span className="font-medium">Amount:</span> {phpFormat(selectedInvoice.amountPHP)}</p>}
                  {selectedInvoice.issuedAt && <p><span className="font-medium">Date:</span> {selectedInvoice.issuedAt}</p>}
                </div>
              )}
            </div>
          )}

          <Field>
            <Label>File</Label>
            <Input ref={fileRef} type="file" accept="image/*,.pdf,.jpg,.jpeg,.png,.webp" />
          </Field>

          {!isServiceInvoice && (
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <Label>Issued date <span className="text-muted-foreground">(optional)</span></Label>
                <Input type="date" value={issuedAt} onChange={(e) => setIssuedAt(e.target.value)} />
              </Field>
              <Field>
                <Label>Expiry / renewal <span className="text-muted-foreground">(optional)</span></Label>
                <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
              </Field>
            </div>
          )}

          <Field>
            <Label>Notes <span className="text-muted-foreground">(optional)</span></Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isServiceInvoice ? "e.g. Wise transfer ref, conversion note" : "e.g. Stamped by RDO 003 on 2025-07-22"}
            />
          </Field>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex gap-2 pt-1">
            <Button type="submit" disabled={isPending} className="flex-1 gap-2">
              <Upload className="h-4 w-4" />
              {isPending
                ? "Uploading…"
                : isServiceInvoice
                  ? "Upload & Log Payment"
                  : "Save to Vault"}
            </Button>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Standalone trigger button that opens the upload dialog. */
export function VaultUploadButton({ defaultType }: { defaultType?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" className="gap-2" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Upload Document
      </Button>
      <VaultUploadDialog open={open} onOpenChange={setOpen} defaultType={defaultType} />
    </>
  );
}
