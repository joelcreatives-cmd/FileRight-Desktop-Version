import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { dateLong, currentTaxableYearPh, phpFormat } from "@/lib/format";
import { getRegimeLabel, getTaxpayerTypeLabel, getSignatureName, titleCase } from "@/lib/profile-utils";
import { EditFlagsButton } from "./edit-flags-dialog";
import { BackupButton } from "./backup-button";
import { ResetButton } from "./reset-dialog";
import { DisplayModeToggle } from "./display-mode-toggle";
import { RulesUpdateControls } from "./rules-update-button";
import { getVisibility } from "@/lib/advisor/display-mode";
import { getEffectiveRules, getRulesMeta } from "@/lib/rules/effective";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const profile = await prisma.taxpayerProfile.findFirst();

  if (!profile) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center">
        <p className="text-muted-foreground">No taxpayer profile found. Restore a backup or reinstall FileRight to set it up again.</p>
      </div>
    );
  }

  const rows: [string, string][] = [
    ["TIN", profile.tin],
    ["Full name", getSignatureName(profile.fullName)],
    ["Trade name", titleCase(profile.tradeName)],
    ["RDO", `${profile.rdoCode} — ${titleCase(profile.rdoName)}`],
    ["Address", titleCase(profile.registeredAddress)],
    ["Taxpayer type", getTaxpayerTypeLabel(profile.taxpayerType)],
    ["Line of business", titleCase(profile.lineOfBusiness)],
    ["PSIC code", profile.psicCode],
    ["Registration date", dateLong(profile.registrationDate)],
    ["Invoice serial range", `${String(profile.invoiceSerialStart).padStart(4, "0")} – ${String(profile.invoiceSerialEnd).padStart(4, "0")}`],
  ];

  const flagRows: Array<[string, string]> = [
    ["Tax regime", getRegimeLabel(profile.regime)],
    ["VAT registered", profile.vatRegistered ? "Yes" : "No"],
    ["Mixed-income earner", profile.mixedIncomeEarner ? "Yes" : "No"],
    ["GPP partner", profile.isGppPartner ? "Yes" : "No"],
    ["Subject to OPT (non-§116)", profile.subjectToOptNon116 ? "Yes" : "No"],
    ["COR corrected (1905)", profile.corCorrected ? "Yes" : "Pending"],
    [
      "8% election locked for",
      profile.regimeLockedYear ? `TY ${profile.regimeLockedYear}` : "—",
    ],
  ];

  const currentTY = currentTaxableYearPh();

  // Effective BIR rules registry + freshness, for the "BIR rules & updates" card.
  const rules = getEffectiveRules();
  const rulesMeta = getRulesMeta();
  const holidayYears = Array.from(
    new Set(Object.keys(rules.holidays).map((d) => d.slice(0, 4))),
  ).sort();
  const holidayRange =
    holidayYears.length > 0
      ? `${holidayYears[0]}–${holidayYears[holidayYears.length - 1]}`
      : "—";
  const pct = (n: number) => `${(n * 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
  const rulesRows: Array<[string, string]> = [
    ["8% income tax rate", pct(rules.tax.eightPctRate)],
    ["Annual allowance", phpFormat(rules.tax.annualDeductionPHP)],
    ["VAT / 8% ceiling", phpFormat(rules.tax.vatThresholdPHP)],
    ["Surcharge (EOPT Micro)", pct(rules.penalties.surchargeRateEoptMicro)],
    ["Interest p.a. (EOPT Micro)", pct(rules.penalties.annualInterestRateEoptMicro)],
    ["Holiday calendar", `${holidayRange} (${holidayYears.length} yrs)`],
  ];
  const staleTone =
    rulesMeta.staleness.severity === "warning"
      ? "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400"
      : rulesMeta.staleness.severity === "info"
        ? "border-blue-500/30 bg-blue-500/5 text-blue-700 dark:text-blue-400"
        : "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400";

  // Compute what STREAMLINED mode would hide for this profile right now.
  // We force-evaluate the helper as if displayMode="STREAMLINED" so the
  // summary stays accurate even when the user is still on FULL.
  const streamlinedVisibility = getVisibility({
    regime: profile.regime,
    vatRegistered: profile.vatRegistered,
    mixedIncomeEarner: profile.mixedIncomeEarner,
    isGppPartner: profile.isGppPartner,
    subjectToOptNon116: profile.subjectToOptNon116,
    displayMode: "STREAMLINED",
    regimeLockedYear: profile.regimeLockedYear,
  });
  const hiddenSummary: string[] = [];
  if (!streamlinedVisibility.showRegimeWizard) {
    hiddenSummary.push('Advisor → "Regime Comparison" wizard');
  }
  if (!streamlinedVisibility.showDeductibilityWizard) {
    hiddenSummary.push('Advisor → "Expense Deductibility Check" wizard (8% regime — nothing is deductible)');
  }
  if (!streamlinedVisibility.showRegimeWindowAdvisor) {
    hiddenSummary.push('Advisor banner: "Regime election window open (Jan 1 – May 15)"');
  }
  if (!streamlinedVisibility.showMixedIncomeCopy) {
    hiddenSummary.push('Mixed-income hints in wizards and KB');
  }
  if (!streamlinedVisibility.showGraduatedReferences) {
    hiddenSummary.push('Graduated / OSD / itemized references throughout');
  }

  return (
    <div className="space-y-8 max-w-2xl mx-auto">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="text-muted-foreground text-sm mt-1">Taxpayer profile from BIR COR</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Taxpayer profile</CardTitle>
          <CardDescription>From your Certificate of Registration — read only.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex gap-4 py-1.5 border-b last:border-0">
              <span className="w-44 shrink-0 text-muted-foreground">{label}</span>
              <span className="font-medium">{value}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Tax election flags</CardTitle>
              <CardDescription>
                Drive 8% disqualification warnings and the mixed-income branch of the tax engine.
              </CardDescription>
            </div>
            <EditFlagsButton
              profile={{
                regime: profile.regime,
                vatRegistered: profile.vatRegistered,
                mixedIncomeEarner: profile.mixedIncomeEarner,
                isGppPartner: profile.isGppPartner,
                subjectToOptNon116: profile.subjectToOptNon116,
                regimeLockedYear: profile.regimeLockedYear,
              }}
              currentTaxableYear={currentTY}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {flagRows.map(([label, value]) => (
            <div key={label} className="flex gap-4 py-1.5 border-b last:border-0">
              <span className="w-44 shrink-0 text-muted-foreground">{label}</span>
              <span className="font-medium">{value}</span>
            </div>
          ))}
          {!profile.corCorrected && (
            <div className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-400">
              COR correction (Form 1905) is pending. File 1905 at {profile.rdoCode ? `RDO ${profile.rdoCode}` : "your RDO"} to fix the 8% checkbox and upload the stamped acknowledgment to the Vault.
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Display</CardTitle>
          <CardDescription>
            Choose whether the UI shows every feature (default) or auto-adapts to your tax type.
            Streamlined mode derives visibility from your flags above — no per-feature toggles.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DisplayModeToggle
            currentMode={profile.displayMode === "STREAMLINED" ? "STREAMLINED" : "FULL"}
            profileSummary={{
              regime: profile.regime,
              mixedIncomeEarner: profile.mixedIncomeEarner,
              isGppPartner: profile.isGppPartner,
              subjectToOptNon116: profile.subjectToOptNon116,
              vatRegistered: profile.vatRegistered,
              regimeLockedYear: profile.regimeLockedYear,
            }}
            hiddenSummary={hiddenSummary}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Data backup</CardTitle>
          <CardDescription>
            Download a JSON snapshot of every record. BIR requires retention of books and supporting
            documents for at least 10 years (RR 5-2014). Store the file off-site.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <BackupButton />
        </CardContent>
      </Card>

      <Card id="rules" className="scroll-mt-20">
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <div>
              <CardTitle className="text-base">BIR rules &amp; updates</CardTitle>
              <CardDescription>
                Tax rates, thresholds, penalties, and the holiday calendar the app computes with.
                These are a human-vetted snapshot — the app never scrapes BIR. It runs fully offline
                on the bundled rules; updates arrive as a curated file you sync or import.
              </CardDescription>
            </div>
            <span
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                rulesMeta.source === "synced"
                  ? "border-primary/30 bg-primary/10 text-primary"
                  : "border-muted-foreground/20 bg-muted text-muted-foreground"
              }`}
            >
              {rulesMeta.source === "synced" ? "Synced" : "Bundled"} · v{rulesMeta.version}
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className={`rounded-md border p-3 text-xs ${staleTone}`}>
            {rulesMeta.staleness.message}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
            {rulesRows.map(([label, value]) => (
              <div key={label} className="flex gap-4 py-1 border-b last:border-0 sm:last:border-b">
                <span className="w-44 shrink-0 text-muted-foreground">{label}</span>
                <span className="font-medium tabular-nums">{value}</span>
              </div>
            ))}
          </div>

          {rules.notices.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Advisory notices
              </p>
              {rules.notices.map((n) => (
                <div
                  key={n.id}
                  className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs"
                >
                  <p className="font-semibold text-amber-700 dark:text-amber-400">{n.title}</p>
                  <p className="text-muted-foreground mt-0.5">{n.body}</p>
                  {n.url && (
                    <a
                      href={n.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline mt-1 inline-block"
                    >
                      Open issuance
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          <RulesUpdateControls
            feedConfigured={rulesMeta.feedConfigured}
            isSynced={rulesMeta.source === "synced"}
          />

          <p className="text-xs text-muted-foreground">
            {rulesMeta.feedConfigured
              ? `Remote feed configured. Last reviewed ${rulesMeta.reviewedDate}.`
              : `Bundle-only — no remote feed set. Reviewed ${rulesMeta.reviewedDate}. Set RULES_FEED_URL to enable “Check for updates”, or import a curated rules file.`}
          </p>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-base text-destructive">Danger zone</CardTitle>
          <CardDescription>
            Permanently delete every record and Vault file. The dialog walks through four
            confirmation steps before anything is wiped.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ResetButton />
        </CardContent>
      </Card>
    </div>
  );
}
