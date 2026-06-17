"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/ui/field";
import { CalendarClock, X } from "lucide-react";

interface Props {
  form: string;
  taxableYear: number;
  quarter: number; // 0 for annual, 1-3 for quarterly
  label: string;   // display name e.g. "1701A Annual"
  currentDate?: string;   // ISO date string if override already exists
  currentReason?: string;
}

export function DeadlineOverrideDialog({
  form,
  taxableYear,
  quarter,
  label,
  currentDate,
  currentReason,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(currentDate ?? "");
  const [reason, setReason] = useState(currentReason ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasOverride = Boolean(currentDate);

  async function save() {
    if (!date || !reason.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/deadlines/override", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ form, taxableYear, quarter, overrideDate: date, reason }),
      });
      if (!res.ok) throw new Error(await res.text());
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/deadlines/override", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ form, taxableYear, quarter }),
      });
      if (!res.ok) throw new Error(await res.text());
      setDate("");
      setReason("");
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to remove");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded-md transition-colors ${
          hasOverride
            ? "bg-primary/10 text-primary font-medium"
            : "text-muted-foreground hover:text-foreground hover:bg-muted"
        }`}
      >
        <CalendarClock className="h-3 w-3" />
        {hasOverride ? "Extended" : "BIR extended?"}
      </button>

      <Dialog open={open} onOpenChange={(v) => { if (!v) setOpen(false); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-primary" />
              Override deadline
            </DialogTitle>
            <DialogDescription>
              {label} · Taxable Year {taxableYear}
              {quarter > 0 ? ` Q${quarter}` : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mt-1">
            <Field>
              <Label>New deadline date</Label>
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>

            <Field>
              <Label>BIR issuance reference</Label>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. RMC 12-2026"
              />
              <p className="text-xs text-muted-foreground">
                The Revenue Memorandum Circular number authorising the extension.
              </p>
            </Field>

            {error && (
              <p className="text-xs text-destructive">{error}</p>
            )}

            <div className="flex gap-2 pt-1">
              <Button
                onClick={save}
                disabled={!date || !reason.trim() || saving}
                className="flex-1"
              >
                {saving ? "Saving…" : "Save extension"}
              </Button>
              {hasOverride && (
                <Button
                  variant="outline"
                  size="icon"
                  onClick={remove}
                  disabled={saving}
                  title="Remove override"
                  aria-label="Remove override"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
