"use client";

import { useState } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { phpFormat, monoNumber } from "@/lib/format";
import { PaymentTable } from "./payment-table";
import type { EditablePayment } from "./edit-payment-dialog";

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

export function YearFilter({
  years,
  paymentsByYear,
  clients,
  defaultYear,
}: {
  /** All taxable years that have at least one payment, sorted descending. */
  years: number[];
  /** Flat record — key is the year as a string (JSON keys are always strings). */
  paymentsByYear: Record<string, PaymentRow[]>;
  clients: Client[];
  /** Pre-selected year (current calendar year). */
  defaultYear: number;
}) {
  const [selected, setSelected] = useState(defaultYear);

  const payments = paymentsByYear[String(selected)] ?? [];
  const yearGross = payments.reduce((s, p) => s + p.grossPHP, 0);

  return (
    <div className="space-y-4">
      {/* Year pills */}
      {years.length > 1 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground">Year:</span>
          {years.map((yr) => (
            <button
              key={yr}
              onClick={() => setSelected(yr)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                yr === selected
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground hover:bg-muted/80"
              }`}
            >
              {yr}
            </button>
          ))}
        </div>
      )}

      {/* Payment card for selected year */}
      {payments.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No payments recorded for TY {selected}.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">TY {selected} payments</CardTitle>
              <Badge variant="outline" className={monoNumber}>
                {phpFormat(yearGross)}
              </Badge>
            </div>
            <CardDescription>
              {payments.length} payment{payments.length === 1 ? "" : "s"}{" "}
              recorded
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PaymentTable
              payments={payments}
              clients={clients}
              yearGross={yearGross}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
