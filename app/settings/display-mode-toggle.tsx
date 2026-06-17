"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Check, Layers, Layers2 } from "lucide-react";
import { toast } from "sonner";

interface Props {
  currentMode: "FULL" | "STREAMLINED";
  profileSummary: {
    regime: string;
    mixedIncomeEarner: boolean;
    isGppPartner: boolean;
    subjectToOptNon116: boolean;
    vatRegistered: boolean;
    regimeLockedYear: number | null;
  };
  /** Plain-English list of what STREAMLINED mode would hide for this profile. */
  hiddenSummary: string[];
}

export function DisplayModeToggle({ currentMode, hiddenSummary }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"FULL" | "STREAMLINED">(currentMode);

  function save(next: "FULL" | "STREAMLINED") {
    setError(null);
    setMode(next);
    startTransition(async () => {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayMode: next }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Save failed.");
        setMode(currentMode);
        return;
      }
      toast.success(
        next === "STREAMLINED"
          ? "Streamlined display enabled — UI adapts to your tax type."
          : "Full display restored."
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <ModeOption
          icon={Layers}
          title="Full display"
          subtitle="Show every feature (default)"
          active={mode === "FULL"}
          disabled={isPending}
          onClick={() => save("FULL")}
        />
        <ModeOption
          icon={Layers2}
          title="Streamlined"
          subtitle="Auto-adapt to my tax type"
          active={mode === "STREAMLINED"}
          disabled={isPending}
          onClick={() => save("STREAMLINED")}
        />
      </div>

      {mode === "STREAMLINED" && hiddenSummary.length > 0 && (
        <div className="rounded-md border bg-muted/30 p-3">
          <p className="text-xs font-medium mb-1.5">Hidden right now (based on your flags):</p>
          <ul className="text-[11px] text-muted-foreground space-y-0.5 list-disc pl-4">
            {hiddenSummary.map((item) => <li key={item}>{item}</li>)}
          </ul>
          <p className="text-[11px] text-muted-foreground mt-2">
            Change any tax flag above and this list updates automatically — visibility derives
            from your profile, not a per-feature toggle.
          </p>
        </div>
      )}

      {mode === "STREAMLINED" && hiddenSummary.length === 0 && (
        <p className="text-[11px] text-muted-foreground">
          Nothing currently hidden — your flags indicate every feature is relevant.
        </p>
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function ModeOption({
  icon: Icon,
  title,
  subtitle,
  active,
  disabled,
  onClick,
}: {
  icon: typeof Layers;
  title: string;
  subtitle: string;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      disabled={disabled}
      className={`h-auto justify-start gap-3 px-4 py-3 text-left ${active ? "border-primary bg-primary/5" : ""}`}
    >
      <Icon className={`h-4 w-4 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`} />
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium flex items-center gap-1.5">
          {title}
          {active && <Check className="h-3.5 w-3.5 text-primary" />}
        </div>
        <div className="text-[11px] text-muted-foreground font-normal">{subtitle}</div>
      </div>
    </Button>
  );
}
