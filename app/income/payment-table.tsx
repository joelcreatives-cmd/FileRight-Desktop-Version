"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { phpFormat, dateLong, monoNumber } from "@/lib/format";
import { deletePayment } from "./actions";
import { EditPaymentDialog, type EditablePayment } from "./edit-payment-dialog";
import { toast } from "sonner";

type PaymentRow = EditablePayment & {
  clientName: string | null;
  invoiceSerial: string | null;
  grossPHP: number;
};

type Client = {
  id: string;
  name: string;
  country: string;
  defaultCurrency: string;
};

export function PaymentTable({
  payments,
  clients,
  yearGross,
}: {
  payments: PaymentRow[];
  clients: Client[];
  yearGross: number;
}) {
  const [editTarget, setEditTarget] = useState<PaymentRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear any pending confirm-reset timer if the component unmounts, so
  // setConfirmDelete is not called on a torn-down tree.
  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  function handleDeleteClick(id: string) {
    if (confirmDelete === id) {
      // Second click — confirmed
      if (confirmTimerRef.current) {
        clearTimeout(confirmTimerRef.current);
        confirmTimerRef.current = null;
      }
      startTransition(async () => {
        try {
          await deletePayment(id);
          setConfirmDelete(null);
          toast.success("Payment deleted.");
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          toast.error(`Delete failed: ${msg}`);
          setConfirmDelete(null);
        }
      });
    } else {
      setConfirmDelete(id);
      // Auto-cancel after 3s if user doesn't confirm. Track the handle so we
      // can cancel it on unmount or on a real confirmation.
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => {
        setConfirmDelete((prev) => (prev === id ? null : prev));
        confirmTimerRef.current = null;
      }, 3000);
    }
  }

  return (
    <>
      <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead className="text-left text-muted-foreground text-xs">
          <tr>
            <th className="pb-2 font-medium">Date</th>
            <th className="pb-2 font-medium">Client</th>
            <th className="pb-2 font-medium">Invoice</th>
            <th className="pb-2 font-medium text-right">Foreign</th>
            <th className="pb-2 font-medium text-right">Rate</th>
            <th className="pb-2 font-medium text-right">PHP Gross</th>
            <th className="pb-2 w-16" />
          </tr>
        </thead>
        <tbody>
          {payments.map((p) => (
            <tr key={p.id} className="border-t group">
              <td className="py-2 text-muted-foreground">
                {dateLong(p.receivedAt)}
              </td>
              <td className="py-2">{p.clientName ?? "—"}</td>
              <td className="py-2 font-mono text-xs text-muted-foreground">
                {p.invoiceSerial ?? "—"}
              </td>
              <td className={`py-2 text-right ${monoNumber}`}>
                {p.currency !== "PHP"
                  ? `${p.currency} ${p.grossForeign.toLocaleString("en-US", {
                      minimumFractionDigits: 2,
                    })}`
                  : "—"}
              </td>
              <td className={`py-2 text-right ${monoNumber} text-xs text-muted-foreground`}>
                {p.currency !== "PHP" ? p.fxRate.toFixed(4) : "—"}
              </td>
              <td className={`py-2 text-right font-semibold ${monoNumber}`}>
                {phpFormat(p.grossPHP)}
              </td>

              {/* Action buttons — always visible on touch; on desktop they reveal on
                  row hover or keyboard focus (so they're reachable without a mouse). */}
              <td className="py-2 pl-2">
                <div className="flex items-center gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6"
                    title="Edit"
                    aria-label={`Edit payment${p.clientName ? ` from ${p.clientName}` : ""}`}
                    onClick={() => setEditTarget(p)}
                  >
                    <Pencil className="h-3 w-3" />
                  </Button>
                  <Button
                    size="icon"
                    variant={confirmDelete === p.id ? "destructive" : "ghost"}
                    className="h-6 w-6"
                    title={
                      confirmDelete === p.id
                        ? "Click again to confirm delete"
                        : "Delete"
                    }
                    aria-label={
                      confirmDelete === p.id
                        ? "Confirm delete payment"
                        : `Delete payment${p.clientName ? ` from ${p.clientName}` : ""}`
                    }
                    disabled={isPending}
                    onClick={() => handleDeleteClick(p.id)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2">
            <td colSpan={6} className="py-2 text-xs text-muted-foreground">
              Total
            </td>
            <td className={`py-2 text-right font-semibold ${monoNumber}`}>
              {phpFormat(yearGross)}
            </td>
          </tr>
        </tfoot>
      </table></div>

      {editTarget && (
        <EditPaymentDialog
          payment={editTarget}
          clients={clients}
          open={true}
          onOpenChange={(v) => {
            if (!v) setEditTarget(null);
          }}
        />
      )}
    </>
  );
}
