"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { RefreshCw, Upload, RotateCcw } from "lucide-react";

/**
 * Controls for keeping the BIR rules current. All actions hit /api/rules/sync.
 * - Check for updates: pulls the configured curated feed (RULES_FEED_URL).
 * - Import rules file: applies a curated rules JSON the user has on disk (offline).
 * - Revert to bundled: drops the synced cache, back to what shipped with the app.
 */
export function RulesUpdateControls({
  feedConfigured,
  isSynced,
}: {
  feedConfigured: boolean;
  isSynced: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<null | "sync" | "import" | "clear">(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function post(body: object, kind: "sync" | "import" | "clear") {
    setBusy(kind);
    try {
      const res = await fetch("/api/rules/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(data.error ?? "Rules update failed.");
        return;
      }
      if (kind === "clear") {
        toast.success("Reverted to the rules bundled with the app.");
      } else {
        toast.success(`BIR rules updated — version ${data.version} (reviewed ${data.reviewedDate}).`);
      }
      router.refresh();
    } catch {
      toast.error("Could not reach the app server.");
    } finally {
      setBusy(null);
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file later
    if (!file) return;
    let doc: unknown;
    try {
      doc = JSON.parse(await file.text());
    } catch {
      toast.error("That file isn't valid JSON.");
      return;
    }
    await post({ doc }, "import");
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        onClick={() => post({}, "sync")}
        disabled={!feedConfigured || busy !== null}
        variant="outline"
        className="gap-2"
        title={feedConfigured ? undefined : "Set RULES_FEED_URL to enable a remote feed"}
      >
        <RefreshCw className={`h-4 w-4 ${busy === "sync" ? "animate-spin" : ""}`} />
        Check for updates
      </Button>

      <Button
        onClick={() => fileRef.current?.click()}
        disabled={busy !== null}
        variant="outline"
        className="gap-2"
      >
        <Upload className="h-4 w-4" />
        Import rules file…
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        onChange={onFile}
        className="hidden"
      />

      {isSynced && (
        <Button
          onClick={() => post({ action: "clear" }, "clear")}
          disabled={busy !== null}
          variant="ghost"
          className="gap-2 text-muted-foreground"
        >
          <RotateCcw className="h-4 w-4" />
          Revert to bundled
        </Button>
      )}
    </div>
  );
}
