/**
 * Wizard definitions — pure TypeScript, no server-only imports.
 * Safe to import in both server and client components.
 */
import type { WizardDef, WizardAnswers, WizardResult, WizardStep } from "./types";
import { estimatePenalty } from "@/lib/bir/penalties";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function graduated(taxable: number): number {
  if (taxable <= 250_000) return 0;
  if (taxable <= 400_000) return (taxable - 250_000) * 0.15;
  if (taxable <= 800_000) return 22_500 + (taxable - 400_000) * 0.2;
  if (taxable <= 2_000_000) return 102_500 + (taxable - 800_000) * 0.25;
  if (taxable <= 8_000_000) return 402_500 + (taxable - 2_000_000) * 0.3;
  return 2_202_500 + (taxable - 8_000_000) * 0.35;
}

function php(n: number) {
  // Match the app-wide convention: display amounts as whole pesos.
  return `₱${Math.round(n).toLocaleString("en-PH", { maximumFractionDigits: 0 })}`;
}

// ---------------------------------------------------------------------------
// Wizard definitions
// ---------------------------------------------------------------------------

const deductibility: WizardDef = {
  id: "deductibility",
  title: "Expense Deductibility Check",
  description: "Is this expense tax-deductible under your current regime?",
  color: "text-amber-600",
  bgColor: "bg-amber-50",
  entryStep: "expense-type",
  steps: {
    "expense-type": {
      id: "expense-type",
      question: "What type of expense is this?",
      hint: "Pick the category that best describes what you spent money on.",
      type: "choice",
      choices: [
        {
          label: "Software / SaaS subscription",
          value: "software",
          description: "Adobe CC, GitHub, Figma, Notion, Canva, etc.",
          next: "business-use",
        },
        {
          label: "Internet or utilities",
          value: "utilities",
          description: "Monthly internet, electricity, water",
          next: "business-use",
        },
        {
          label: "Computer, phone, or equipment",
          value: "equipment",
          description: "Laptop, monitor, desk, phone, accessories",
          next: "business-use",
        },
        {
          label: "Professional fees",
          value: "prof-fees",
          description: "Bookkeeper, accountant, lawyer retainer",
          next: "business-use",
        },
        {
          label: "Transport or delivery",
          value: "transport",
          description: "Grab, LBC, courier, courier fees",
          next: "business-use",
        },
        {
          label: "Meals or entertainment",
          value: "meals",
          description: "Client lunch, team meal, coffee meetings",
          next: "business-use",
        },
        {
          label: "SSS / PhilHealth / Pag-IBIG contribution",
          value: "contributions",
          description: "Mandatory government social contributions",
          next: "result-contributions",
        },
        {
          label: "Something else",
          value: "other",
          description: "Any other business-related outflow",
          next: "business-use",
        },
      ],
    } satisfies WizardStep,

    "business-use": {
      id: "business-use",
      question: "Is this expense directly for your freelance work?",
      hint: "Partial business use still counts for bookkeeping, even though it doesn't reduce tax under 8%.",
      type: "choice",
      choices: [
        { label: "Yes — 100% for my freelance business", value: "yes", next: "result" },
        { label: "Partly — mixed personal and business use", value: "partial", next: "result" },
        { label: "No — mostly personal", value: "no", next: "result-personal" },
      ],
    } satisfies WizardStep,

    "result": {
      id: "result",
      question: "",
      type: "result",
      result: (answers: WizardAnswers): WizardResult => {
        const type = String(answers["expense-type"] ?? "expense");
        const typeLabel: Record<string, string> = {
          software: "software subscriptions",
          utilities: "internet and utilities",
          equipment: "equipment purchases",
          "prof-fees": "professional fees",
          transport: "transport and delivery",
          meals: "meals and entertainment",
          other: "this type of expense",
        };
        const businessUse = String(answers["business-use"] ?? "yes");
        const isPartial = businessUse === "partial";

        return {
          title: "Not deductible under the 8% regime",
          highlight: "warning",
          conclusion:
            `Under NIRC §24(A)(2)(b) as amended by the TRAIN Law, the 8% flat rate is applied to ` +
            `gross receipts minus the fixed ₱250,000 annual allowance — and nothing else. ` +
            `You cannot deduct ${typeLabel[type] ?? "this expense"} from your taxable gross, ` +
            `regardless of how legitimate the business purpose is.\n\n` +
            (isPartial
              ? "Even though you're using it partly for business, partial deductibility is also not available under 8%.\n\n"
              : "") +
            `The ₱250,000 allowance is the substitute for itemized deductions, OSD, and the basic personal exemption. ` +
            `It is a flat annual amount — you do not need to prove individual expenses against it.`,
          citations: [
            "NIRC §24(A)(2)(b) — 8% income tax option for self-employed individuals and professionals",
            "RR 8-2018 — Implementing Rules for the TRAIN Act on SEI taxation",
            "BIR RMC 50-2018 — Clarifications on the 8% flat rate option",
          ],
          nextSteps: [
            { label: "Record in expenses for cashflow tracking and audit trail", href: "/expenses" },
            { label: "Run the regime comparison — if expenses are high, graduated may save more", href: "/advisor/wizard/regime-decision" },
            { label: "Read: why expenses don't reduce 8% tax", href: "/advisor/kb/deductibility-under-8pct" },
          ],
        };
      },
    } satisfies WizardStep,

    "result-personal": {
      id: "result-personal",
      question: "",
      type: "result",
      result: (): WizardResult => ({
        title: "Personal expenses are not deductible in any regime",
        highlight: "info",
        conclusion:
          "Purely personal expenses cannot be deducted under either the 8% regime or the graduated regime. " +
          "Under the graduated + itemized path, only ordinary and necessary business expenses qualify. " +
          "Under 8%, no individual expenses qualify at all.\n\n" +
          "No action needed — do not record this in your books of accounts (CDJ).",
        citations: ["NIRC §34(A) — Allowable itemized deductions apply only to business/professional expenses"],
        nextSteps: [{ label: "No action needed — do not log in your Cash Disbursement Journal" }],
      }),
    } satisfies WizardStep,

    "result-contributions": {
      id: "result-contributions",
      question: "",
      type: "result",
      result: (): WizardResult => ({
        title: "Mandatory but not deductible under 8%",
        highlight: "info",
        conclusion:
          "SSS, PhilHealth, and Pag-IBIG contributions are mandatory for self-employed individuals under Philippine law. " +
          "They cannot be deducted from gross receipts under the 8% regime.\n\n" +
          "Under the graduated + itemized regime, they reduce your taxable income — that's one reason high earners with large expenses " +
          "sometimes benefit from switching.\n\n" +
          "Record them in your Cash Disbursement Journal as an operating outflow. Non-payment can result in surcharges " +
          "and may block your SSS/PhilHealth loan eligibility or government clearances.",
        citations: [
          "RA 11199 — Social Security Act of 2018 (SSS mandatory for self-employed)",
          "RA 7875 — National Health Insurance Act (PhilHealth)",
          "RA 9679 — Home Development Mutual Fund Law (Pag-IBIG)",
        ],
        nextSteps: [
          { label: "Log in expenses as mandatory outflow", href: "/expenses" },
          { label: "View contribution tracker", href: "/contributions" },
        ],
      }),
    } satisfies WizardStep,
  },
};

// ---------------------------------------------------------------------------

const regimeDecision: WizardDef = {
  id: "regime-decision",
  title: "Regime Comparison",
  description: "Compare 8% vs graduated to see which minimizes your tax bill this year.",
  color: "text-violet-600",
  bgColor: "bg-violet-50",
  entryStep: "eligibility",
  steps: {
    "eligibility": {
      id: "eligibility",
      question: "8% eligibility — do any of these apply to you?",
      hint: "Per RR 8-2018, the 8% option is unavailable to VAT-registered taxpayers, partners in a General Professional Partnership (GPP), and those subject to Other Percentage Tax outside NIRC §116 (amusement, franchise, stock-transaction).",
      type: "choice",
      choices: [
        {
          label: "None of these apply to me",
          value: "eligible",
          next: "mixed-income",
        },
        {
          label: "I am VAT-registered",
          value: "vat",
          next: "ineligible-vat",
        },
        {
          label: "I am a partner in a GPP",
          value: "gpp",
          next: "ineligible-gpp",
        },
        {
          label: "I am subject to OPT outside §116",
          value: "opt",
          next: "ineligible-opt",
        },
      ],
    } satisfies WizardStep,

    "mixed-income": {
      id: "mixed-income",
      question: "Do you also have compensation income from an employer?",
      hint: "Mixed-income earners CAN elect 8% on business/professional income, but the ₱250,000 allowance does NOT apply — it is absorbed by the graduated bracket on compensation.",
      type: "choice",
      choices: [
        {
          label: "No, self-employed / professional only",
          value: "self-employed",
          next: "projected-gross",
          meta: { __mixedIncome: false },
        },
        {
          label: "Yes, I also have employer compensation",
          value: "mixed",
          next: "projected-gross",
          meta: { __mixedIncome: true },
        },
      ],
    } satisfies WizardStep,

    "projected-gross": {
      id: "projected-gross",
      question: "What is your projected gross receipts for this taxable year?",
      hint: "Use your actual YTD figure if the year is in progress, or estimate for the full year. Use BUSINESS/PROFESSIONAL income only — exclude compensation if you are mixed-income.",
      type: "number",
      unit: "PHP",
      defaultValue: 500_000,
      next: "projected-expenses",
    } satisfies WizardStep,

    "projected-expenses": {
      id: "projected-expenses",
      question: "What are your estimated total allowable business expenses?",
      hint: "Internet, software, professional fees, SSS/PhilHealth/Pag-IBIG, depreciation, etc. These would reduce your taxable income only under graduated + itemized.",
      type: "number",
      unit: "PHP",
      defaultValue: 80_000,
      next: "result",
    } satisfies WizardStep,

    "ineligible-vat": {
      id: "ineligible-vat",
      question: "",
      type: "result",
      result: (): WizardResult => ({
        title: "8% election unavailable — VAT-registered",
        highlight: "error",
        conclusion:
          "VAT-registered taxpayers are categorically barred from the 8% optional rate, regardless of gross sales (RR 8-2018). You must use the graduated income tax + 12% VAT regime. To switch to 8%, you would first need to de-register from VAT via Form 1905 and meet the ≤ ₱3M threshold.",
        citations: [
          "RR 8-2018 §3(B)(1) — 8% election unavailable to VAT-registered taxpayers",
          "NIRC §236(H) — VAT registration cancellation",
        ],
        nextSteps: [
          { label: "Stay on graduated + VAT for this taxable year" },
          { label: "Consult a CPA if you intend to de-register from VAT" },
        ],
      }),
    } satisfies WizardStep,

    "ineligible-gpp": {
      id: "ineligible-gpp",
      question: "",
      type: "result",
      result: (): WizardResult => ({
        title: "8% election unavailable — GPP partner",
        highlight: "error",
        conclusion:
          "Partners in a General Professional Partnership are disqualified from the 8% option (RR 8-2018). Distributive shares from a GPP are already net of cost at the partnership level; the partner reports the share at graduated rates under NIRC §24(A)(1). Other professional income earned outside the GPP may follow a different regime — consult your CPA.",
        citations: [
          "RR 8-2018 §3(B)(2) — GPP partners excluded from 8% election",
          "NIRC §26 — General Professional Partnerships",
        ],
        nextSteps: [
          { label: "Use the graduated rate on your distributive share" },
          { label: "Read: 8% regime rules", href: "/advisor/kb/eight-percent-regime" },
        ],
      }),
    } satisfies WizardStep,

    "ineligible-opt": {
      id: "ineligible-opt",
      question: "",
      type: "result",
      result: (): WizardResult => ({
        title: "8% election unavailable — OPT outside §116",
        highlight: "error",
        conclusion:
          "Taxpayers subject to Other Percentage Tax under NIRC sections other than §116 (e.g., amusement, franchise, overseas communications, stock transactions) cannot elect 8% (RR 8-2018). Only taxpayers whose only percentage tax exposure is the §116 3% on gross sales may use 8% in lieu of both.",
        citations: [
          "RR 8-2018 §3(B)(3) — Disqualification when subject to OPT outside §116",
          "NIRC §117–§127 — Other Percentage Taxes",
        ],
        nextSteps: [
          { label: "Continue with graduated income tax + the applicable OPT" },
          { label: "Consult a CPA — these regimes have nuanced sourcing rules" },
        ],
      }),
    } satisfies WizardStep,

    "result": {
      id: "result",
      question: "",
      type: "result",
      result: (answers: WizardAnswers): WizardResult => {
        const gross = Number(answers["projected-gross"] ?? 0);
        const expenses = Number(answers["projected-expenses"] ?? 0);
        const mixedIncome = Boolean(answers.__mixedIncome);

        // Mixed-income: NO ₱250k allowance, tax = 8% × gross from peso 1.
        const tax8 = mixedIncome
          ? gross * 0.08
          : Math.max(0, (gross - 250_000) * 0.08);

        const osdBase = Math.max(0, gross - gross * 0.4); // 40% OSD
        const taxGradOsd = graduated(osdBase) + gross * 0.03; // + 3% PT

        const itemizedBase = Math.max(0, gross - expenses);
        const taxGradItemized = graduated(itemizedBase) + gross * 0.03; // + 3% PT

        const best = Math.min(tax8, taxGradOsd, taxGradItemized);
        const recommend =
          best === tax8
            ? "8% Flat Rate"
            : best === taxGradOsd
            ? "Graduated + OSD (40%)"
            : "Graduated + Itemized";

        const savings8vsGrad = Math.min(taxGradOsd, taxGradItemized) - tax8;

        let conclusion =
          `Projected gross: ${php(gross)} | Estimated expenses: ${php(expenses)}` +
          (mixedIncome ? " | Mixed-income earner" : "") +
          `\n\n` +
          `8% Flat Rate: ${php(tax8)} ` +
          (mixedIncome
            ? "(income tax only, no Percentage Tax — no ₱250k allowance for mixed-income)\n"
            : "(income tax only, no Percentage Tax)\n") +
          `Graduated + OSD (40%): ${php(taxGradOsd)} (income tax + 3% PT)\n` +
          `Graduated + Itemized: ${php(taxGradItemized)} (income tax + 3% PT)\n\n` +
          `Recommended: ${recommend}`;

        if (recommend === "8% Flat Rate") {
          conclusion += `\n\nStaying on 8% saves you ${php(savings8vsGrad)} vs the best graduated option. ` +
            (mixedIncome
              ? "Note: as a mixed-income earner, you pay 8% on every peso of business gross (no ₱250k allowance) — the comparison already reflects this."
              : "It also requires simpler bookkeeping — no expense documentation is needed to claim the ₱250k allowance.");
        } else {
          conclusion +=
            `\n\nSwitching to graduated could save ${php(Math.abs(savings8vsGrad))}. ` +
            `However, you must signal this on your first 1701Q of the year. ` +
            `Consult a licensed CPA before switching — the estimates here are directional only.`;
        }

        return {
          title: `Recommended: ${recommend}`,
          highlight: recommend === "8% Flat Rate" ? "success" : "warning",
          conclusion,
          citations: [
            "NIRC §24(A)(1) — Graduated income tax rates for individuals (TRAIN: 0–35%)",
            "NIRC §24(A)(2)(b) — 8% flat rate option (TRAIN Law, RA 10963)",
            "RR 8-2018 — Mixed-income earners: no ₱250k allowance on 8% election",
            "NIRC §34(L) — Optional Standard Deduction (40% of gross receipts)",
            "NIRC §116 — Percentage Tax (3%) applicable to non-VAT registered taxpayers not on 8%",
          ],
          nextSteps:
            recommend === "8% Flat Rate"
              ? [
                  { label: "Confirm 8% election on your Q1 1701Q", href: "/filings" },
                  { label: "Read: 8% regime rules in detail", href: "/advisor/kb/eight-percent-regime" },
                ]
              : [
                  { label: "Consult a licensed CPA before switching — these numbers are estimates" },
                  { label: "Read: regime comparison details", href: "/advisor/kb/eight-percent-regime" },
                  { label: "If switching, note the different 1701Q form variant applies" },
                ],
        };
      },
    } satisfies WizardStep,
  },
};

// ---------------------------------------------------------------------------

const receivePayment: WizardDef = {
  id: "receive-payment",
  title: "Receive Payment",
  description: "Log a new payment and see its tax impact on your current quarter.",
  color: "text-emerald-600",
  bgColor: "bg-emerald-50",
  entryStep: "currency",
  steps: {
    "currency": {
      id: "currency",
      question: "What currency did you receive?",
      type: "choice",
      choices: [
        { label: "US Dollar (USD)", value: "USD", description: "Wise, Payoneer, PayPal — US clients", next: "foreign-amount" },
        { label: "British Pound (GBP)", value: "GBP", description: "UK clients (Paddle, Bear North Digital)", next: "foreign-amount" },
        { label: "Euro (EUR)", value: "EUR", description: "European clients", next: "foreign-amount" },
        { label: "Philippine Peso (PHP)", value: "PHP", description: "Direct PHP payment from local client", next: "php-amount" },
      ],
    } satisfies WizardStep,

    "foreign-amount": {
      id: "foreign-amount",
      question: "How much did you receive (gross, before bank fees)?",
      hint: "Enter the gross amount billed to the client. BIR taxes on gross at the BSP reference rate on the day funds were credited.",
      type: "number",
      unit: "foreign",
      defaultValue: 1000,
      next: "ytd-before",
    } satisfies WizardStep,

    "php-amount": {
      id: "php-amount",
      question: "How much PHP did you receive?",
      type: "number",
      unit: "PHP",
      defaultValue: 50_000,
      next: "ytd-before",
    } satisfies WizardStep,

    "ytd-before": {
      id: "ytd-before",
      question: "What was your YTD gross receipts before this payment?",
      hint: "Check your Income page for the current year-to-date total. This determines your incremental tax for this quarter.",
      type: "number",
      unit: "PHP",
      defaultValue: 0,
      next: "result",
    } satisfies WizardStep,

    "result": {
      id: "result",
      question: "",
      type: "result",
      result: (answers: WizardAnswers): WizardResult => {
        const currency = String(answers["currency"] ?? "USD");
        const foreignAmt = Number(answers["foreign-amount"] ?? 0);
        const phpAmt = Number(answers["php-amount"] ?? 0);
        const ytdBefore = Number(answers["ytd-before"] ?? 0);

        // Approximate rates — user should use actual BSP rate when logging
        const approxRates: Record<string, number> = { USD: 56.5, GBP: 71.5, EUR: 62.0, PHP: 1 };
        const rate = approxRates[currency] ?? 56.5;
        const phpEstimate = currency === "PHP" ? phpAmt : foreignAmt * rate;

        const ytdAfter = ytdBefore + phpEstimate;
        const taxBefore = Math.max(0, (ytdBefore - 250_000) * 0.08);
        const taxAfter = Math.max(0, (ytdAfter - 250_000) * 0.08);
        const incrementalTax = Math.max(0, taxAfter - taxBefore);

        const vatRemaining = Math.max(0, 3_000_000 - ytdAfter);
        const vatWarning = ytdAfter >= 2_500_000;

        let conclusion = "";
        if (currency !== "PHP") {
          conclusion += `Estimated PHP value: ${php(phpEstimate)} (${currency} ${foreignAmt.toLocaleString()} × approx. ${rate} BSP rate)\n`;
          conclusion += `⚠ Use the actual BSP reference rate for the day funds were credited — this is an estimate only.\n\n`;
        }
        conclusion += `Updated YTD gross: ${php(ytdAfter)}\n`;
        conclusion += `Incremental income tax this quarter: ${php(incrementalTax)}\n`;
        conclusion += vatWarning
          ? `\n🔴 VAT threshold: only ${php(vatRemaining)} remaining until ₱3M — review now.`
          : `\nVAT threshold: ${php(vatRemaining)} remaining until ₱3M.`;

        return {
          title: `${php(phpEstimate)} estimated — log it in Income & FX`,
          highlight: vatWarning ? "warning" : "success",
          conclusion,
          citations: [
            "BIR Revenue Regulation — FX conversion at BSP reference rate on date of receipt",
            "NIRC §24(A)(2)(b) — 8% applied quarterly on YTD gross receipts",
          ],
          nextSteps: [
            { label: "Log in Income & FX with the actual BSP rate", href: "/income" },
            { label: "Issue Service Invoice for this payment", href: "/invoices" },
            ...(vatWarning
              ? [{ label: "Read: VAT threshold rules — urgent", href: "/advisor/kb/vat-threshold" }]
              : []),
          ],
        };
      },
    } satisfies WizardStep,
  },
};

// ---------------------------------------------------------------------------

const lateFiling: WizardDef = {
  id: "late-filing",
  title: "Late Filing Resolution",
  description: "Compute exact penalties for an overdue return and get a step-by-step resolution plan.",
  color: "text-red-600",
  bgColor: "bg-red-50",
  entryStep: "select-return",
  steps: {
    "select-return": {
      id: "select-return",
      question: "Which overdue return are you resolving?",
      hint: "Penalties are computed per return. Resolve each separately.",
      type: "choice",
      choices: [], // populated at runtime from server data
    } satisfies WizardStep,

    "confirm-tax": {
      id: "confirm-tax",
      question: "What is the basic income tax due on this return?",
      hint: "For a zero-revenue period, enter 0. The app pre-fills the computed amount — correct it if you have a different figure.",
      type: "number",
      unit: "PHP",
      defaultValue: 0,
      next: "result",
    } satisfies WizardStep,

    "result": {
      id: "result",
      question: "",
      type: "result",
      result: (answers: WizardAnswers): WizardResult => {
        const basicTax = Number(answers["confirm-tax"] ?? 0);
        const dueDate = String(answers["__dueDate"] ?? new Date().toISOString().slice(0, 10));

        // Use the same EOPT-aware estimator the advisor and 1701A page use, so all
        // three surfaces agree. Every app user is Micro (gross < ₱3M under 8%), so
        // RR 6-2024 applies: surcharge 10%, interest 6% p.a., compromise halved.
        const { surcharge, interest, compromise, totalDue, daysLate } = estimatePenalty(
          basicTax,
          new Date(dueDate)
        );

        const conclusion =
          `Return was due ${dueDate} — ${daysLate} day${daysLate === 1 ? "" : "s"} overdue.\n\n` +
          `Basic income tax:           ${php(basicTax)}\n` +
          `Surcharge (10%, EOPT):      ${php(surcharge)}\n` +
          `Interest (6% × ${daysLate}d, EOPT): ${php(interest)}\n` +
          `Compromise (EOPT-reduced):  ${php(compromise)}\n` +
          `─────────────────────────────────────\n` +
          `Estimated total:            ${php(totalDue)}\n\n` +
          `Penalties are reduced for Micro/Small taxpayers under EOPT (RR 6-2024). The BIR officer will compute the final amount at submission; this estimate may differ slightly due to rounding and the exact rate the RDO applies.`;

        return {
          title: `Estimated total due: ${php(totalDue)}`,
          highlight: "error",
          conclusion,
          citations: [
            "NIRC §248(A) — 25% surcharge for late filing of a return (10% under EOPT for Micro/Small)",
            "NIRC §249 — 12% per annum interest on unpaid tax (6% under EOPT for Micro/Small)",
            "RMO 7-2015 Annex A — Compromise penalty schedule (halved under EOPT / RR 6-2024)",
          ],
          nextSteps: [
            {
              label: "Open eBIRForms, select the correct form, fill fields, validate, submit",
              href: "https://www.bir.gov.ph/index.php/eservices/ebirforms.html",
            },
            {
              label:
                "Pay at RDO 003 counter, or via GCash / Maya / LandBank LinkBiz (AAB-enrolled)",
            },
            {
              label:
                "Bring: signed printout of the return, all income invoices for the period, proof of payment",
            },
            {
              label: "Save the Tax Return Receipt Confirmation email + payment reference to Vault",
              href: "/vault",
            },
            { label: "Mark the filing as resolved in the Filings module", href: "/filings" },
          ],
        };
      },
    } satisfies WizardStep,
  },
};

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

export const WIZARDS: Record<string, WizardDef> = {
  deductibility,
  "regime-decision": regimeDecision,
  "receive-payment": receivePayment,
  "late-filing": lateFiling,
};
