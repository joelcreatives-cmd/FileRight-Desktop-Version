"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { todayIsoPh } from "@/lib/format";
import { AlertTriangle, Clock } from "lucide-react";

export interface UrgentDeadline {
  label: string;
  taxableYear: number;
  effectiveDate: string;
  daysUntil: number;
  bucket: string;
}

const STORAGE_KEY = "bir-urgent-dismissed";

// Use the Philippine wall-clock date as the "dismissed today" key so the reminder
// resets on the PH day boundary, consistent with the rest of the app (todayIsoPh).
function todayIso(): string {
  return todayIsoPh();
}

function subscribeStorage(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}

function getDismissedSnapshot(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(STORAGE_KEY) === todayIso();
}

export function UrgentReminderModal({ deadlines }: { deadlines: UrgentDeadline[] }) {
  // Derive "dismissed today" from localStorage via useSyncExternalStore so we
  // never have to call setState inside an effect on mount.
  const dismissedPersisted = useSyncExternalStore(
    subscribeStorage,
    getDismissedSnapshot,
    () => true, // SSR: render as dismissed/closed
  );
  const [dismissedLocal, setDismissedLocal] = useState(false);

  const open = deadlines.length > 0 && !dismissedPersisted && !dismissedLocal;

  function dismiss() {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, todayIso());
    }
    setDismissedLocal(true);
  }

  if (deadlines.length === 0) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) dismiss(); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0" />
            <DialogTitle>Upcoming deadline</DialogTitle>
          </div>
          <DialogDescription>
            You have {deadlines.length === 1 ? "a filing" : `${deadlines.length} filings`} due soon.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 mt-1">
          {deadlines.map((d) => (
            <div
              key={d.label + d.taxableYear}
              className="flex items-center justify-between rounded-lg border p-3"
            >
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
                <div>
                  <div className="font-medium text-sm">
                    {d.label}
                    <span className="text-muted-foreground ml-1">Taxable Year {d.taxableYear}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">Due {d.effectiveDate}</div>
                </div>
              </div>
              <Badge
                variant={d.daysUntil <= 3 ? "destructive" : "secondary"}
                className="shrink-0"
              >
                {d.daysUntil === 0 ? "today" : `in ${d.daysUntil}d`}
              </Badge>
            </div>
          ))}
        </div>

        <Button className="w-full mt-2" onClick={dismiss}>
          Got it
        </Button>
      </DialogContent>
    </Dialog>
  );
}
