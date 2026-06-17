"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Wallet } from "lucide-react";
import { AddPaymentDialog } from "@/app/income/add-payment-dialog";

type Client = { id: string; name: string; country: string; defaultCurrency: string };

interface Props {
  serial: string;
  clientId?: string;
  amountPHP?: number;
  issuedAt?: string;
  clients: Client[];
}

export function LogPaymentButton({ serial, clientId, amountPHP, issuedAt, clients }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="h-7 px-2 text-xs gap-1 text-amber-600 border-amber-300 hover:bg-amber-50 hover:text-amber-700"
        onClick={() => setOpen(true)}
      >
        <Wallet className="h-3 w-3" />
        Log payment
      </Button>
      <AddPaymentDialog
        clients={clients}
        defaultSerial={serial}
        defaultClientId={clientId}
        defaultAmountPHP={amountPHP}
        defaultReceivedAt={issuedAt}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
