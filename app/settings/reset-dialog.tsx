"use client";

import { useState, useTransition } from "react";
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
import { AlertTriangle, Download, ShieldAlert, Trash2, Check } from "lucide-react";
import { toast } from "sonner";

const CONFIRMATION_PHRASE = "DELETE ALL MY DATA";

type Step = "warning" | "backup" | "phrase" | "options" | "wiping";

export function ResetButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="destructive"
        className="gap-2"
        onClick={() => setOpen(true)}
      >
        <Trash2 className="h-4 w-4" />
        Reset app to defaults…
      </Button>
      <ResetDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

function ResetDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("warning");
  const [phrase, setPhrase] = useState("");
  const [backupAcknowledged, setBackupAcknowledged] = useState(false);
  const [reseed, setReseed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function reset() {
    setStep("warning");
    setPhrase("");
    setBackupAcknowledged(false);
    setReseed(false);
    setError(null);
  }

  function close(v: boolean) {
    if (!v) reset();
    onOpenChange(v);
  }

  function downloadBackup() {
    window.location.href = "/api/backup";
  }

  function performReset() {
    setError(null);
    setStep("wiping");
    startTransition(async () => {
      const res = await fetch("/api/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmation: phrase,
          backupAcknowledged,
          reseed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Reset failed.");
        setStep("options");
        return;
      }
      const detail =
        `Wiped database` +
        (data.vaultFilesDeleted ? `, deleted ${data.vaultFilesDeleted} vault file${data.vaultFilesDeleted === 1 ? "" : "s"}` : "") +
        (data.reseeded ? `, re-seeded with demo data` : "");
      toast.success(`App reset complete. ${detail}.`);
      onOpenChange(false);
      reset();
      // Hard-reload so all server components re-render against the empty/seeded DB
      router.refresh();
      setTimeout(() => window.location.assign("/"), 200);
    });
  }

  const phraseMatches = phrase === CONFIRMATION_PHRASE;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-destructive shrink-0" />
            <DialogTitle>Reset app to defaults</DialogTitle>
          </div>
          <DialogDescription>
            This is irreversible. It wipes every record in the database and every file in
            the Vault. Walk through the four steps below to confirm.
          </DialogDescription>
        </DialogHeader>

        {/* Step indicator */}
        <div className="flex items-center gap-1 my-1">
          {(["warning", "backup", "phrase", "options"] as Step[]).map((s, i) => {
            const order: Step[] = ["warning", "backup", "phrase", "options"];
            const reached = order.indexOf(step) >= i || step === "wiping";
            return (
              <div
                key={s}
                className={`h-1.5 flex-1 rounded ${reached ? "bg-destructive" : "bg-muted"}`}
              />
            );
          })}
        </div>

        {/* Step 1: warning */}
        {step === "warning" && (
          <div className="space-y-4">
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                <div className="space-y-2">
                  <p className="font-medium text-destructive">
                    You are about to permanently delete:
                  </p>
                  <ul className="text-xs space-y-1 list-disc pl-4 text-muted-foreground">
                    <li>Your taxpayer profile (TIN, RDO, regime, all tax-election flags)</li>
                    <li>All clients, projects, payments, and service invoices</li>
                    <li>All expenses and import batches</li>
                    <li>All filings (1701Q, 1701A), deadlines, and overrides</li>
                    <li>All contributions (SSS, PhilHealth, Pag-IBIG)</li>
                    <li>All 2307 withholding certificates</li>
                    <li>All FX rate cache entries</li>
                    <li>All advisor artifacts (wizard runs, year-end letters)</li>
                    <li>
                      <strong>All Vault files</strong> (uploaded PDFs and photos in
                      <code className="text-[10px] bg-muted px-1 mx-0.5 rounded">data/vault/</code>)
                    </li>
                  </ul>
                  <p className="text-xs text-muted-foreground">
                    BIR requires retention of books and supporting documents for
                    <strong className="text-foreground"> at least 10 years</strong> (RR 5-2014).
                    Make sure you have an off-site backup before proceeding.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => close(false)}>Cancel</Button>
              <Button variant="destructive" className="flex-1" onClick={() => setStep("backup")}>
                I understand — continue
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: backup */}
        {step === "backup" && (
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/30 p-4 text-sm space-y-3">
              <p className="font-medium">Step 2 of 4 — Back up your data first</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Download a JSON snapshot of every table now. The Vault files are
                <em> not </em>in that JSON — back them up separately by zipping
                <code className="text-[10px] bg-muted px-1 mx-0.5 rounded">data/vault/</code>.
              </p>
              <Button onClick={downloadBackup} variant="outline" className="gap-2 w-full">
                <Download className="h-4 w-4" />
                Download backup.json
              </Button>
              <label className="flex gap-2 cursor-pointer select-none mt-2">
                <input
                  type="checkbox"
                  checked={backupAcknowledged}
                  onChange={(e) => setBackupAcknowledged(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-input accent-primary"
                />
                <span className="text-xs leading-snug">
                  I have downloaded the backup file and saved any Vault attachments I need to keep.
                </span>
              </label>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep("warning")}>Back</Button>
              <Button
                variant="destructive"
                className="flex-1"
                disabled={!backupAcknowledged}
                onClick={() => setStep("phrase")}
              >
                Continue
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: type phrase */}
        {step === "phrase" && (
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/30 p-4 text-sm space-y-3">
              <p className="font-medium">Step 3 of 4 — Type the confirmation phrase</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Type the phrase exactly as shown below. This prevents accidental clicks from
                wiping your data.
              </p>
              <div className="rounded bg-background border px-3 py-2 font-mono text-sm tracking-wide">
                {CONFIRMATION_PHRASE}
              </div>
              <Field className="space-y-3">
                <Label className="text-xs">Type the phrase here:</Label>
                <Input
                  value={phrase}
                  onChange={(e) => setPhrase(e.target.value)}
                  placeholder=""
                  autoFocus
                />
                {phrase.length > 0 && !phraseMatches && (
                  <p className="text-[11px] text-destructive">Doesn&apos;t match. Type exactly as shown.</p>
                )}
                {phraseMatches && (
                  <p className="text-[11px] text-emerald-600 flex items-center gap-1">
                    <Check className="h-3 w-3" /> Match — you may continue.
                  </p>
                )}
              </Field>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep("backup")}>Back</Button>
              <Button
                variant="destructive"
                className="flex-1"
                disabled={!phraseMatches}
                onClick={() => setStep("options")}
              >
                Continue
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: options + final confirm */}
        {step === "options" && (
          <div className="space-y-4">
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm space-y-3">
              <p className="font-medium text-destructive">Step 4 of 4 — Final confirmation</p>
              <label className="flex gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={reseed}
                  onChange={(e) => setReseed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-input accent-primary"
                />
                <span className="text-xs leading-snug">
                  <span className="font-medium">Re-seed with demo data after reset</span>
                  <span className="block text-[11px] text-muted-foreground mt-0.5">
                    Runs <code className="bg-muted px-1 rounded">npx tsx prisma/seed.ts</code> after wiping.
                    Leave unchecked to start with an empty database.
                  </span>
                </span>
              </label>
              {error && (
                <p className="text-xs text-destructive border-t border-destructive/20 pt-2">{error}</p>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep("phrase")}>Back</Button>
              <Button
                variant="destructive"
                className="flex-1 gap-2"
                disabled={isPending}
                onClick={performReset}
              >
                <Trash2 className="h-4 w-4" />
                Yes, delete everything now
              </Button>
            </div>
          </div>
        )}

        {/* Step 5: wiping */}
        {step === "wiping" && (
          <div className="py-8 text-center text-sm text-muted-foreground space-y-2">
            <Trash2 className="h-6 w-6 mx-auto text-destructive animate-pulse" />
            <p>Resetting the app…</p>
            {reseed && <p className="text-xs">Re-seeding demo data (this can take a few seconds)…</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
