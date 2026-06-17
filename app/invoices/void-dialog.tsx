"use client";

import { useState, useTransition } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { voidInvoice } from "./actions";
import { toast } from "sonner";
import { XCircle, Lock } from "lucide-react";

/**
 * Mark-void control for a Service Invoice row.
 *
 * BIR rule context: a pre-printed bound book has a fixed serial range. Every
 * serial must be accounted for in order. If you wrote the physical paper in
 * error (wrong client, wrong amount, deal fell through, duplicate), the
 * correct treatment is to write "VOID" across both copies in the book and
 * record the void here. The serial cannot be reused.
 *
 * `paid` — when true (invoice already has a logged Payment), voiding is not
 * a legitimate action because it would break tie-out between the Cash
 * Receipts Journal and the invoice register. In that case we render a
 * disabled "Locked" affordance with a tooltip explaining the recovery path.
 */
export function VoidDialog({
  serial,
  paid = false,
}: {
  serial: string;
  paid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function handleVoid() {
    if (!reason.trim()) {
      setError("Reason is required.");
      return;
    }
    startTransition(async () => {
      try {
        await voidInvoice(serial, reason);
        toast.success(`Invoice ${serial} voided.`);
        setOpen(false);
        setReason("");
        setError("");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        toast.error(msg);
      }
    });
  }

  if (paid) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span className="inline-flex items-center gap-1 h-7 px-2 text-xs text-muted-foreground/70 cursor-not-allowed select-none">
              <Lock className="h-3 w-3" />
              Locked
            </span>
          }
        />
        <TooltipContent className="max-w-sm">
          <p className="font-medium text-foreground mb-1">Cannot void a paid invoice</p>
          <p className="text-muted-foreground">
            This serial is tied to a logged payment in your Cash Receipts Journal.
            Voiding it would break the CRJ tie-out, which BIR flags during audit.
          </p>
          <p className="text-muted-foreground mt-1">
            If the payment was a mistake: delete it under Income first, then this
            serial becomes voidable.
          </p>
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 gap-1"
              onClick={() => setOpen(true)}
            >
              <XCircle className="h-3 w-3" />
              Mark void
            </Button>
          }
        />
        <TooltipContent className="max-w-sm">
          <p className="font-medium text-foreground mb-1">Mark this serial as void</p>
          <p className="text-muted-foreground">
            Use this when the physical invoice was written in error (wrong client,
            wrong amount, duplicate, or the deal fell through).
          </p>
          <p className="text-muted-foreground mt-1">
            You will be asked for a reason for the BIR audit trail. The serial cannot
            be reused — pre-printed books require sequential numbering. Also write
            &ldquo;VOID&rdquo; across both copies in the physical book.
          </p>
        </TooltipContent>
      </Tooltip>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Void Invoice {serial}</DialogTitle>
            <DialogDescription>
              Records this serial as VOID in your register. <strong>Also write
              &ldquo;VOID&rdquo; across both copies in the physical book</strong>{" "}
              — BIR auditors reconcile the digital register against the bound
              book. The serial cannot be reused.
            </DialogDescription>
          </DialogHeader>
          <Field className="mt-2">
            <Label>Reason</Label>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Written in error — duplicate entry"
              rows={2}
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </Field>
          <div className="flex gap-2 mt-2">
            <Button
              variant="destructive"
              onClick={handleVoid}
              disabled={isPending}
              className="flex-1"
            >
              {isPending ? "Voiding…" : "Confirm Void"}
            </Button>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
