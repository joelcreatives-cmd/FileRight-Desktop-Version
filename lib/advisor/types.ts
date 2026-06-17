export type CheckSeverity = "critical" | "warning" | "info" | "ok";

/**
 * Optional quantitative urgency metadata used by the advisor UI to surface
 * the financial consequence of inaction at a glance. All amounts in PHP.
 *
 * - `dueDate` is ISO YYYY-MM-DD (rolled past weekends/holidays where applicable).
 * - `daysLate` is positive for overdue, 0 for due-today, negative if there is
 *   still runway (we generally omit it for non-overdue items).
 * - `penaltyPHP` is the estimated *total* penalty as of today (surcharge + interest
 *   + compromise). For overdue items only.
 * - `dailyAccrualPHP` is how much the penalty grows per additional day late —
 *   today's interest. Drives the "growing ₱X/day" motivator copy.
 * - `taxDuePHP` is the basic tax (before penalty) so the UI can show the
 *   composite "₱(base) + ₱(penalty)" total.
 */
export interface CheckUrgency {
  dueDate?: string;
  daysLate?: number;
  taxDuePHP?: number;
  penaltyPHP?: number;
  dailyAccrualPHP?: number;
}

export interface AdvisorCheck {
  id: string;
  severity: CheckSeverity;
  title: string;
  body: string;
  action?: { label: string; href: string };
  /** Optional urgency metadata. Renderer shows badges/totals when present. */
  urgency?: CheckUrgency;
}

export interface KbSection {
  heading?: string;
  body?: string;
  items?: string[];
  cite?: string;
  callout?: { type: "warning" | "info" | "tip"; text: string };
}

export interface KbArticle {
  slug: string;
  title: string;
  summary: string;
  tags: string[];
  sections: KbSection[];
}

export type WizardAnswers = Record<string, string | number | boolean>;

export interface WizardChoice {
  label: string;
  value: string;
  description?: string;
  next: string;
  /** Extra key-value pairs injected into answers when this choice is selected. */
  meta?: Record<string, unknown>;
}

export type WizardStepType = "choice" | "number" | "result";

export interface WizardStep {
  id: string;
  question: string;
  hint?: string;
  type: WizardStepType;
  choices?: WizardChoice[];
  /** Next step id for "number" steps (choices carry their own next). */
  next?: string;
  defaultValue?: number;
  unit?: "PHP" | "foreign" | "%";
  result?: (answers: WizardAnswers) => WizardResult;
}

export type WizardHighlight = "success" | "warning" | "error" | "info";

export interface WizardResult {
  title: string;
  conclusion: string;
  highlight: WizardHighlight;
  citations: string[];
  nextSteps: Array<{ label: string; href?: string }>;
}

export interface WizardDef {
  id: string;
  title: string;
  description: string;
  color: string;
  bgColor: string;
  entryStep: string;
  steps: Record<string, WizardStep>;
}

/**
 * Serializable data passed from server component to the client WizardRunner.
 * No functions — only JSON-safe values.
 */
export interface WizardRuntimeData {
  /** Dynamic choices for a step, keyed by stepId. Overrides static step.choices when present. */
  choices?: Record<string, WizardChoice[]>;
  /** Default numeric values for number steps, keyed by stepId. */
  defaults?: Record<string, number>;
  [key: string]: unknown;
}
