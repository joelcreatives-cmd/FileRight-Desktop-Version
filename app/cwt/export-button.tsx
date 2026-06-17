"use client";

import { useState } from "react";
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
import { Input } from "@/components/ui/input";
import { Download } from "lucide-react";

export function ExportSawtButton({ currentYear }: { currentYear: number }) {
  const [open, setOpen] = useState(false);
  const defaultFrom = `${currentYear}-01-01`;
  const defaultTo = `${currentYear}-12-31`;
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);

  function quarterRange(year: number, q: 1 | 2 | 3 | 4): [string, string] {
    const fromM = (q - 1) * 3 + 1;
    const toM = q * 3;
    const lastDay = new Date(Date.UTC(year, toM, 0)).getUTCDate();
    return [
      `${year}-${String(fromM).padStart(2, "0")}-01`,
      `${year}-${String(toM).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
    ];
  }

  function setQuarter(q: 1 | 2 | 3 | 4) {
    const [f, t] = quarterRange(currentYear, q);
    setFrom(f);
    setTo(t);
  }

  function setFullYear() {
    setFrom(`${currentYear}-01-01`);
    setTo(`${currentYear}-12-31`);
  }

  function handleDownload() {
    const params = new URLSearchParams({ from, to });
    window.location.href = `/api/cwt/export?${params.toString()}`;
    setOpen(false);
  }

  return (
    <>
      <Button size="sm" variant="outline" className="gap-2" onClick={() => setOpen(true)}>
        <Download className="h-3.5 w-3.5" />
        Export SAWT
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Export SAWT</DialogTitle>
            <DialogDescription>
              Generate a Summary Alphalist of Withholding Taxes (CSV) for the selected period.
              Attach to your 1701Q / 1701A as supporting schedule for claimed 2307 credits.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mt-2">
            <div className="flex gap-2 flex-wrap">
              <Button type="button" variant="outline" size="sm" onClick={() => setQuarter(1)}>Q1</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setQuarter(2)}>Q2</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setQuarter(3)}>Q3</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setQuarter(4)}>Q4</Button>
              <Button type="button" variant="outline" size="sm" onClick={setFullYear}>Full year</Button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field>
                <Label>From</Label>
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              <Field>
                <Label>To</Label>
                <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </Field>
            </div>

            <p className="text-[11px] text-muted-foreground leading-relaxed">
              The CSV mirrors the BIR Alphalist Data Entry Module columns: Payee TIN, Payor TIN,
              ATC, income payment, tax withheld, certificate ref. Open it in Excel or import to the
              official Alphalist app for eSubmission.
            </p>

            <div className="flex gap-2 pt-1">
              <Button onClick={handleDownload} className="flex-1 gap-2">
                <Download className="h-4 w-4" />
                Download CSV
              </Button>
              <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
