"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";
import { monoNumber } from "@/lib/format";

/**
 * One row of the eBIRForms field-by-field guide. Click anywhere on the row
 * to copy the raw value (e.g. "112793.28" — not the formatted "₱112,793.28")
 * so it pastes cleanly into eBIRForms numeric fields.
 *
 * - `value` — the actual string copied to clipboard. Numeric strings should
 *   already be in eBIRForms' expected format ("123.45", no commas, no ₱).
 * - `display` — optional pretty rendering of the value (e.g. phpFormat).
 *   Defaults to `value` so a plain string field doubles up.
 * - `hint` — small helper text under the value, e.g. "Q1 — enter 0."
 * - `highlight` — emphasizes critical rows (gross, tax payable).
 */
export function CopyableField({
  label,
  value,
  display,
  hint,
  highlight = false,
}: {
  label: string;
  value: string;
  display?: string;
  hint?: string;
  highlight?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    if (!value) return;
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`w-full flex items-start justify-between gap-3 py-2 px-2 -mx-2 rounded-md text-left transition-colors hover:bg-muted/60 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        highlight ? "bg-amber-50/40 dark:bg-amber-950/10" : ""
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">{label}</p>
        {hint && <p className="text-[10px] text-muted-foreground/80 mt-0.5">{hint}</p>}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span
          className={`text-sm font-semibold ${monoNumber} ${
            highlight ? "text-foreground" : "text-foreground"
          }`}
        >
          {display ?? value}
        </span>
        <span className="text-muted-foreground group-hover:text-primary transition-colors">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
        </span>
      </div>
    </button>
  );
}
