"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
  ExternalLink,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WIZARDS } from "@/lib/advisor/wizards";
import type {
  WizardAnswers,
  WizardChoice,
  WizardResult,
  WizardRuntimeData,
} from "@/lib/advisor/types";

interface Props {
  wizardId: string;
  runtimeData?: WizardRuntimeData;
}

type HistoryEntry = { stepId: string; answers: WizardAnswers };

export function WizardRunner({ wizardId, runtimeData = {} }: Props) {
  const wizard = WIZARDS[wizardId];

  const [stepId, setStepId] = useState<string>(wizard?.entryStep ?? "");
  const [answers, setAnswers] = useState<WizardAnswers>({});
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [numberInput, setNumberInput] = useState<string>("");

  const step = wizard ? wizard.steps[stepId] : undefined;

  // Compute result if on result step. Must run on every render to keep hook order
  // stable even when the early-return paths below fire.
  const result: WizardResult | null = useMemo(() => {
    if (!step || step.type !== "result" || !step.result) return null;
    try {
      return step.result(answers);
    } catch {
      return null;
    }
  }, [step, answers]);

  if (!wizard) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center text-muted-foreground">
        Wizard not found.
      </div>
    );
  }

  if (!step) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center text-muted-foreground">
        Step not found: {stepId}
      </div>
    );
  }

  // Local alias so function declarations below pick up the narrowed type
  // through the closure (function declarations don't re-narrow `step` from
  // the surrounding control flow on their own).
  const currentStep = step;

  // Resolve choices: use runtime choices if step has none
  const resolvedChoices: WizardChoice[] =
    currentStep.choices && currentStep.choices.length > 0
      ? currentStep.choices
      : (runtimeData.choices?.[currentStep.id] ?? []);

  // Current default for number step
  const runtimeDefault =
    currentStep.type === "number" && answers["__dueDate"]
      ? (runtimeData.defaults?.[String(answers["__dueDate"])] ?? currentStep.defaultValue ?? 0)
      : (currentStep.defaultValue ?? 0);

  function goTo(nextStepId: string, extraAnswers: WizardAnswers = {}) {
    setHistory((h) => [...h, { stepId, answers }]);
    setAnswers((a) => ({ ...a, ...extraAnswers }));
    setStepId(nextStepId);
    setNumberInput("");
  }

  function goBack() {
    const prev = history[history.length - 1];
    if (!prev) return;
    setStepId(prev.stepId);
    setAnswers(prev.answers);
    setHistory((h) => h.slice(0, -1));
    setNumberInput("");
  }

  function reset() {
    setStepId(wizard.entryStep);
    setAnswers({});
    setHistory([]);
    setNumberInput("");
  }

  function handleChoice(choice: WizardChoice) {
    const extra: WizardAnswers = {
      [currentStep.id]: choice.value,
      ...(choice.meta as WizardAnswers | undefined),
    };
    // For late-filing: inject default tax when choosing a return
    if (wizardId === "late-filing" && currentStep.id === "select-return") {
      const defaultTax = (choice.meta?.__defaultTax as number) ?? 0;
      extra["__defaultTax"] = defaultTax;
    }
    goTo(choice.next, extra);
  }

  function handleNumber() {
    // Empty/invalid input falls back to the pre-filled default (surfaced in the UI
    // hint below the field). Clamp to >= 0 so a stray "-" can't feed a negative
    // amount into the tax/penalty math.
    const parsed = parseFloat(numberInput);
    const val = Math.max(0, Number.isFinite(parsed) ? parsed : runtimeDefault);
    const next = currentStep.next!;
    goTo(next, { [currentStep.id]: val });
  }

  const canGoBack = history.length > 0;

  // -----------------------------------------------------------------------
  // Special: no overdue returns
  if (
    wizardId === "late-filing" &&
    step.id === "select-return" &&
    resolvedChoices.length === 0
  ) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <WizardHeader wizard={wizard} onReset={reset} canGoBack={false} onBack={goBack} />
        <Card>
          <CardContent className="pt-6 pb-6">
            <div className="flex items-center gap-3 text-emerald-600">
              <CheckCircle2 className="h-6 w-6 shrink-0" />
              <div>
                <p className="font-semibold">No overdue returns found</p>
                <p className="text-sm text-muted-foreground mt-0.5">
                  All your expected filings are either on time or already marked as filed.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Link href="/advisor" className="text-sm text-primary hover:underline flex items-center gap-1">
          <ChevronLeft className="h-3 w-3" /> Back to Advisor
        </Link>
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // Result step
  if (step.type === "result" && result) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <WizardHeader wizard={wizard} onReset={reset} canGoBack onBack={goBack} />

        {/* Result card */}
        <Card className={resultBg(result.highlight)}>
          <CardHeader>
            <div className="flex items-start gap-3">
              <ResultIcon highlight={result.highlight} />
              <CardTitle className="text-base leading-snug">{result.title}</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <pre className="whitespace-pre-wrap font-sans text-sm text-foreground leading-relaxed">
              {result.conclusion}
            </pre>

            {result.citations.length > 0 && (
              <div className="space-y-1 border-t pt-3">
                <p className="text-[11px] font-semibold text-muted-foreground">LEGAL BASIS</p>
                <ul className="space-y-0.5">
                  {result.citations.map((c) => (
                    <li key={c} className="text-xs text-muted-foreground">
                      · {c}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.nextSteps.length > 0 && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-[11px] font-semibold text-muted-foreground">NEXT STEPS</p>
                {result.nextSteps.map((ns, i) =>
                  ns.href ? (
                    ns.href.startsWith("http") ? (
                      <a
                        key={i}
                        href={ns.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 text-sm text-primary hover:underline"
                      >
                        <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                        {ns.label}
                        <ExternalLink className="h-3 w-3 ml-auto shrink-0" />
                      </a>
                    ) : (
                      <Link
                        key={i}
                        href={ns.href}
                        className="flex items-center gap-2 text-sm text-primary hover:underline"
                      >
                        <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                        {ns.label}
                      </Link>
                    )
                  ) : (
                    <div key={i} className="flex items-start gap-2 text-sm text-foreground">
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 mt-0.5 text-muted-foreground" />
                      {ns.label}
                    </div>
                  )
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex gap-3">
          <button
            onClick={reset}
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Start over
          </button>
          <Link href="/advisor" className="text-sm text-primary hover:underline">
            Back to Advisor
          </Link>
        </div>
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // Choice step
  if (step.type === "choice") {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <WizardHeader
          wizard={wizard}
          onReset={reset}
          canGoBack={canGoBack}
          onBack={goBack}
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{step.question}</CardTitle>
            {step.hint && (
              <p className="text-sm text-muted-foreground mt-1">{step.hint}</p>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            {resolvedChoices.length === 0 ? (
              <p className="text-sm text-muted-foreground">No options available.</p>
            ) : (
              resolvedChoices.map((choice) => (
                <button
                  key={choice.value}
                  onClick={() => handleChoice(choice)}
                  className="w-full text-left rounded-lg border border-border px-4 py-3 hover:border-primary hover:bg-primary/5 transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm group-hover:text-primary transition-colors">
                      {choice.label}
                    </span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </div>
                  {choice.description && (
                    <p className="text-xs text-muted-foreground mt-0.5">{choice.description}</p>
                  )}
                </button>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // Number step
  if (step.type === "number") {
    const defaultVal =
      step.id === "confirm-tax" && answers["__defaultTax"] !== undefined
        ? Number(answers["__defaultTax"])
        : runtimeDefault;

    // Display as whole pesos to match the app-wide convention.
    const displayDefault = Math.round(defaultVal).toLocaleString("en-PH", {
      maximumFractionDigits: 0,
    });

    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <WizardHeader
          wizard={wizard}
          onReset={reset}
          canGoBack={canGoBack}
          onBack={goBack}
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{step.question}</CardTitle>
            {step.hint && (
              <p className="text-sm text-muted-foreground mt-1">{step.hint}</p>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              {step.unit === "PHP" && (
                <span className="text-muted-foreground font-mono text-sm">₱</span>
              )}
              {step.unit === "foreign" && (
                <span className="text-muted-foreground font-mono text-sm">
                  {String(answers["currency"] ?? "USD")}
                </span>
              )}
              <input
                type="number"
                className="flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder={displayDefault}
                value={numberInput}
                onChange={(e) => setNumberInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleNumber();
                }}
                autoFocus
              />
            </div>
            {defaultVal !== 0 && !numberInput && (
              <p className="text-xs text-muted-foreground">
                Pre-filled: {step.unit === "PHP" ? "₱" : ""}
                {displayDefault} — press Continue or change the amount.
              </p>
            )}
            <button
              onClick={handleNumber}
              className="w-full rounded-lg bg-primary text-primary-foreground py-2.5 text-sm font-medium hover:opacity-90 transition-opacity"
            >
              Continue
            </button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return null;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function WizardHeader({
  wizard,
  onReset,
  canGoBack,
  onBack,
}: {
  wizard: { title: string; description: string };
  onReset: () => void;
  canGoBack: boolean;
  onBack: () => void;
}) {
  return (
    <div>
      <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
        <Link href="/advisor" className="hover:text-foreground transition-colors">
          Advisor
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-foreground">{wizard.title}</span>
      </div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{wizard.title}</h1>
          <p className="text-sm text-muted-foreground mt-1">{wizard.description}</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {canGoBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Back
            </button>
          )}
          <button
            onClick={onReset}
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}

function ResultIcon({ highlight }: { highlight: string }) {
  if (highlight === "success")
    return <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />;
  if (highlight === "warning")
    return <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />;
  if (highlight === "error")
    return <XCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />;
  return <Info className="h-5 w-5 text-blue-500 shrink-0 mt-0.5" />;
}

function resultBg(highlight: string): string {
  if (highlight === "success") return "border-emerald-200 bg-emerald-50/50";
  if (highlight === "warning") return "border-amber-200 bg-amber-50/50";
  if (highlight === "error") return "border-destructive/20 bg-destructive/5";
  return "border-blue-200 bg-blue-50/50";
}
