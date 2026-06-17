"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/ui/field";
import { FileDown, BookOpen } from "lucide-react";

function lastDayOfMonth(year: number, month: number): string {
  const d = new Date(Date.UTC(year, month, 0));
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${mm}-${dd}`;
}

function firstDayOfMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

function monthLabel(yyyyMM: string): string {
  const [y, m] = yyyyMM.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function BooksPage() {
  const today = new Date();
  const curYear = today.getFullYear();

  // Default to last completed month (one month back from today)
  const prevMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const prevYYYYMM = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, "0")}`;

  const [fromMonth, setFromMonth] = useState(prevYYYYMM);
  const [toMonth, setToMonth] = useState(prevYYYYMM);
  const [annualYear, setAnnualYear] = useState(String(curYear - 1));
  const [generating, setGenerating] = useState<"monthly" | "annual" | null>(null);
  const [error, setError] = useState<string | null>(null);

  function filenameFromResponse(res: Response, fallback: string): string {
    const cd = res.headers.get("content-disposition") ?? "";
    const match = cd.match(/filename="([^"]+)"/);
    return match?.[1] ?? fallback;
  }

  async function downloadMonthly() {
    const [fy, fm] = fromMonth.split("-").map(Number);
    const [ty, tm] = toMonth.split("-").map(Number);
    const from = firstDayOfMonth(fy, fm);
    const to = lastDayOfMonth(ty, tm);
    const label = encodeURIComponent(monthLabel(toMonth));

    setError(null);
    setGenerating("monthly");
    try {
      const res = await fetch(`/api/books/monthly?from=${from}&to=${to}&label=${label}`);
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filenameFromResponse(res, `statements-BS-IS-${to.replace(/-/g, "")}.pdf`);
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setGenerating(null);
    }
  }

  async function downloadAnnual() {
    setError(null);
    setGenerating("annual");
    try {
      const res = await fetch(`/api/books/annual?year=${annualYear}`);
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filenameFromResponse(res, `${annualYear}-FINANCIAL-STATEMENT.pdf`);
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setGenerating(null);
    }
  }

  return (
    <div className="space-y-8 max-w-3xl mx-auto">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Books & Financial Statements</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Generate PDFs from your recorded transactions.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/5 p-4 text-sm text-red-600">
          {error}
        </div>
      )}

      {/* Monthly pack */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-base">Monthly Pack</CardTitle>
          </div>
          <CardDescription>
            5 pages: Cash Receipt Journal · Cash Disbursement Journal · General Ledger · Income Statement · Balance Sheet
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field>
              <Label>Period start (month)</Label>
              <Input
                type="month"
                value={fromMonth}
                onChange={(e) => setFromMonth(e.target.value)}
              />
            </Field>
            <Field>
              <Label>Period end (month)</Label>
              <Input
                type="month"
                value={toMonth}
                onChange={(e) => setToMonth(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                PDF will be titled &ldquo;{monthLabel(toMonth)}&rdquo;
              </p>
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">
            Use a multi-month range to combine periods (e.g., Oct–Nov 2025).
          </p>
          <Button
            onClick={downloadMonthly}
            disabled={generating !== null}
            className="gap-2"
          >
            <FileDown className="h-4 w-4" />
            {generating === "monthly" ? "Generating…" : "Download Monthly Pack"}
          </Button>
        </CardContent>
      </Card>

      {/* Annual pack */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-base">Annual Financial Statements</CardTitle>
          </div>
          <CardDescription>
            4 pages: Income Statement · Balance Sheet · Statements of Cash Flows · Statements of Changes in Equity
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field className="max-w-xs">
            <Label>Taxable year</Label>
            <Input
              type="number"
              min={2020}
              max={2030}
              value={annualYear}
              onChange={(e) => setAnnualYear(e.target.value)}
            />
          </Field>
          <Button
            onClick={downloadAnnual}
            disabled={generating !== null}
            className="gap-2"
          >
            <FileDown className="h-4 w-4" />
            {generating === "annual" ? "Generating…" : `Download ${annualYear} Financial Statements`}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
