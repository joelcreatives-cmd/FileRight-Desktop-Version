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
import { Label } from "@/components/ui/label";
import { Field } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Pencil, Lock } from "lucide-react";
import { toast } from "sonner";

interface Props {
  profile: {
    regime: string;
    vatRegistered: boolean;
    mixedIncomeEarner: boolean;
    isGppPartner: boolean;
    subjectToOptNon116: boolean;
    regimeLockedYear: number | null;
  };
  currentTaxableYear: number;
}

export function EditFlagsButton(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" className="gap-2" onClick={() => setOpen(true)}>
        <Pencil className="h-3.5 w-3.5" />
        Edit tax flags
      </Button>
      <EditFlagsDialog open={open} onOpenChange={setOpen} {...props} />
    </>
  );
}

function EditFlagsDialog({
  open,
  onOpenChange,
  profile,
  currentTaxableYear,
}: { open: boolean; onOpenChange: (v: boolean) => void } & Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [regime, setRegime] = useState(profile.regime);
  const [vatRegistered, setVatRegistered] = useState(profile.vatRegistered);
  const [mixedIncomeEarner, setMixedIncomeEarner] = useState(profile.mixedIncomeEarner);
  const [isGppPartner, setIsGppPartner] = useState(profile.isGppPartner);
  const [subjectToOptNon116, setSubjectToOptNon116] = useState(profile.subjectToOptNon116);
  const [error, setError] = useState<string | null>(null);

  const regimeLocked = profile.regimeLockedYear === currentTaxableYear;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          regime,
          vatRegistered,
          mixedIncomeEarner,
          isGppPartner,
          subjectToOptNon116,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Save failed.");
        return;
      }
      toast.success("Profile updated.");
      router.refresh();
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Tax election flags</DialogTitle>
          <DialogDescription>
            These flags drive 8% disqualification warnings and the mixed-income
            branch of the tax engine.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-5 mt-2">
          {/* Regime */}
          <Field>
            <Label className="flex items-center gap-1.5">
              Tax regime
              {regimeLocked && <Lock className="h-3 w-3 text-muted-foreground" aria-label="locked" />}
            </Label>
            <Select
              value={regime}
              onValueChange={(v) => setRegime(v ?? regime)}
              disabled={regimeLocked}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="EIGHT_PERCENT">8% Flat Rate</SelectItem>
                <SelectItem value="GRADUATED">Graduated</SelectItem>
              </SelectContent>
            </Select>
            {regimeLocked && (
              <p className="text-[11px] text-muted-foreground">
                Locked for TY {currentTaxableYear} — Q1 1701Q has been filed (RMO 23-2018 irrevocability).
              </p>
            )}
          </Field>

          {/* Flags */}
          <div className="space-y-3">
            <FlagRow
              label="VAT registered"
              hint="If yes, the 8% election is unavailable regardless of gross (RR 8-2018)."
              checked={vatRegistered}
              onChange={setVatRegistered}
            />
            <FlagRow
              label="Mixed-income earner (also has employer compensation)"
              hint="If yes, the ₱250,000 deduction does NOT apply on 8% election — tax = 8% × gross from peso 1."
              checked={mixedIncomeEarner}
              onChange={setMixedIncomeEarner}
            />
            <FlagRow
              label="Partner in a General Professional Partnership"
              hint="GPP partners are disqualified from 8% — distributive shares are already net of cost."
              checked={isGppPartner}
              onChange={setIsGppPartner}
            />
            <FlagRow
              label="Subject to Other Percentage Tax outside NIRC §116"
              hint="Examples: amusement, franchise, or stock-transaction taxes. Disqualifies from 8%."
              checked={subjectToOptNon116}
              onChange={setSubjectToOptNon116}
            />
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex gap-2 pt-1">
            <Button type="submit" disabled={isPending} className="flex-1">
              {isPending ? "Saving…" : "Save"}
            </Button>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FlagRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex gap-3 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-input accent-primary"
      />
      <span className="text-sm leading-snug">
        <span className="font-medium">{label}</span>
        <span className="block text-[11px] text-muted-foreground mt-0.5">{hint}</span>
      </span>
    </label>
  );
}
