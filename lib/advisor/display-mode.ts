/**
 * Display-mode visibility helper.
 *
 * Derives which UI elements / advisor checks / wizards should be shown given
 * the taxpayer's profile. Driven by the `displayMode` field:
 *
 *   FULL        — show everything (default; matches pre-feature behavior).
 *   STREAMLINED — auto-hide features that don't apply to this taxpayer based
 *                 on regime + flags. The visibility derives from existing
 *                 profile data, not stored per-feature, so it stays in sync
 *                 when the user updates flags.
 *
 * The helper is pure / synchronous so it can run in both server and client
 * components without a DB roundtrip.
 */

export interface ProfileForVisibility {
  regime: string;
  vatRegistered: boolean;
  mixedIncomeEarner: boolean;
  isGppPartner: boolean;
  subjectToOptNon116: boolean;
  displayMode: string;
  regimeLockedYear: number | null;
}

export interface VisibilityConfig {
  /** Show the "Regime Comparison" decision wizard in the advisor launcher. */
  showRegimeWizard: boolean;
  /** Show the "Expense Deductibility Check" wizard.
   *  Under 8%, ₱250k allowance is in lieu of itemized — every expense is
   *  non-deductible, so the wizard adds no value. */
  showDeductibilityWizard: boolean;
  /** Show the "Regime election window open (Jan 1 – May 15)" advisor info banner. */
  showRegimeWindowAdvisor: boolean;
  /** Show mixed-income hints/notes throughout the app. */
  showMixedIncomeCopy: boolean;
  /** Show graduated/OSD/itemized references in wizards and KB callouts. */
  showGraduatedReferences: boolean;
  /** Show CWT (2307) UI elements when the user has no certs and no payor that withholds.
   *  Currently always true — CWT applies to all regimes that file income tax. */
  showCwtUi: boolean;
}

/**
 * Returns the visibility config for the given profile. When `displayMode`
 * is "FULL" (default), every flag is true. When "STREAMLINED", individual
 * flags flip off based on the taxpayer's other profile fields.
 */
export function getVisibility(profile: ProfileForVisibility | null): VisibilityConfig {
  // No profile yet → show everything (onboarding).
  if (!profile) {
    return {
      showRegimeWizard: true,
      showDeductibilityWizard: true,
      showRegimeWindowAdvisor: true,
      showMixedIncomeCopy: true,
      showGraduatedReferences: true,
      showCwtUi: true,
    };
  }

  if (profile.displayMode !== "STREAMLINED") {
    return {
      showRegimeWizard: true,
      showDeductibilityWizard: true,
      showRegimeWindowAdvisor: true,
      showMixedIncomeCopy: true,
      showGraduatedReferences: true,
      showCwtUi: true,
    };
  }

  const isEightPercent = profile.regime === "EIGHT_PERCENT";
  const isMixed = profile.mixedIncomeEarner;

  return {
    // On 8% you already chose the regime — hide the comparison wizard.
    // Graduated users still see it (they may want to compare each year).
    showRegimeWizard: !isEightPercent,
    // Under 8% nothing is deductible — the wizard adds no value.
    showDeductibilityWizard: !isEightPercent,
    // 8% filers don't need the "you can switch to graduated" banner.
    showRegimeWindowAdvisor: !isEightPercent,
    // Hide mixed-income copy only when not a mixed-income earner.
    showMixedIncomeCopy: isMixed,
    // Hide graduated references when on 8% — user already chose.
    showGraduatedReferences: !isEightPercent,
    // Always show CWT — applies to every income-tax regime.
    showCwtUi: true,
  };
}
