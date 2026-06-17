import { prisma } from "@/lib/db";
import { computeEightPercentOnYtd, ANNUAL_DEDUCTION_PHP } from "@/lib/tax/eight-percent";
import { bucketCwtByQuarter } from "@/lib/tax/cwt-buckets";
import { estimatePenalty } from "@/lib/bir/penalties";
import { classifyDeadline } from "@/lib/bir/deadlines";
import { incomeTaxDeadlines } from "@/lib/rules/deadlines-server";
import { currentTaxableYearPh, todayIsoPh } from "@/lib/format";
import { redirect } from "next/navigation";
import { WizardClient } from "./wizard-client";

export const dynamic = "force-dynamic";

function phpRound(n: number) { return Math.round(n * 100) / 100; }

async function loadWizardData(year: number, quarter: 1 | 2 | 3) {
  const [profile, allPayments, filings, allCwt] = await Promise.all([
    prisma.taxpayerProfile.findFirst(),
    prisma.payment.findMany({
      where: {
        receivedAt: {
          gte: new Date(Date.UTC(year, 0, 1)),
          lt: new Date(Date.UTC(year + 1, 0, 1)),
        },
      },
      orderBy: { receivedAt: "asc" },
    }),
    prisma.filing.findMany({
      where: { taxableYear: year, form: "1701Q" },
    }),
    // Pull CWT for the whole year (no periodTo filter so cross-quarter certs
    // anchored in the prior period still get split-counted correctly).
    prisma.withholdingCertificate.findMany({
      where: {
        OR: [
          {
            periodTo: {
              gte: new Date(Date.UTC(year, 0, 1)),
              lt: new Date(Date.UTC(year + 1, 0, 1)),
            },
          },
          {
            periodFrom: {
              gte: new Date(Date.UTC(year, 0, 1)),
              lt: new Date(Date.UTC(year + 1, 0, 1)),
            },
          },
        ],
      },
    }),
  ]);

  const mixedIncome = profile?.mixedIncomeEarner ?? false;

  // Bucket payments into quarters
  const byQ = [0, 0, 0, 0]; // index 0 = Q1, etc.
  for (const p of allPayments) {
    const m = p.receivedAt.getUTCMonth();
    const qi = m <= 2 ? 0 : m <= 5 ? 1 : m <= 8 ? 2 : 3;
    byQ[qi] += p.grossPHP;
  }

  // Bucket CWT into quarters with prorata split for multi-quarter certificates
  const cwtByQ = bucketCwtByQuarter(allCwt, year);

  // YTD gross up to selected quarter
  const thisQGross = byQ[quarter - 1];
  const prevQGross = byQ.slice(0, quarter - 1).reduce((s, v) => s + v, 0);
  const ytdGross = prevQGross + thisQGross;

  // YTD CWT up to and including selected quarter
  const thisQCwt = cwtByQ[quarter - 1];
  const prevYtdCwt = cwtByQ.slice(0, quarter - 1).reduce((s, v) => s + v, 0);
  const ytdCwt = prevYtdCwt + thisQCwt;

  // 8% computation — mixed-income skips the ₱250k deduction (RR 8-2018)
  const ytdTaxDue = computeEightPercentOnYtd(ytdGross, mixedIncome);

  // Tax payable this quarter = (YTD tax due − YTD CWT − prior quarter payable)
  const priorQuarterFilings = filings
    .filter((f) => f.quarter != null && f.quarter < quarter && f.status !== "overdue")
    .reduce((s, f) => s + (f.taxDuePHP ?? 0), 0);
  const taxPayable = phpRound(
    Math.max(0, ytdTaxDue - ytdCwt - priorQuarterFilings)
  );

  // Deadline for this quarter
  const deadlines = incomeTaxDeadlines(year);
  const deadline = deadlines.find((d) => d.kind === `FILING_1701Q_Q${quarter}`);
  const today = new Date();
  const deadlineClassified = deadline ? classifyDeadline(deadline, today) : null;

  // Penalty if late — Micro/Small (default true) since gross < ₱3M for 8% filers
  const penalty = deadline && deadlineClassified && deadlineClassified.daysUntil < 0
    ? estimatePenalty(taxPayable, deadline.effectiveDate, {
        paymentDate: today,
        isMicroSmall: !profile?.vatRegistered,
      })
    : null;

  // Already filed this quarter?
  const alreadyFiled = filings.find((f) => f.quarter === quarter && f.status !== "overdue");

  return {
    profile,
    year,
    quarter,
    thisQGross: phpRound(thisQGross),
    prevQGross: phpRound(prevQGross),
    ytdGross: phpRound(ytdGross),
    ytdTaxDue: phpRound(ytdTaxDue),
    ytdCwt: phpRound(ytdCwt),
    thisQCwt: phpRound(thisQCwt),
    taxPayable,
    mixedIncome,
    deduction: mixedIncome ? 0 : ANNUAL_DEDUCTION_PHP,
    taxableBase: phpRound(
      mixedIncome ? ytdGross : Math.max(0, ytdGross - ANNUAL_DEDUCTION_PHP)
    ),
    deadline: deadline ?? null,
    deadlineClassified,
    penalty,
    alreadyFiled: alreadyFiled ?? null,
    noPayment: taxPayable === 0,
  };
}

export default async function Form1701QWizardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const sp = await searchParams;
  // Anchor "today" to PH wall time so the year/quarter pick is what the taxpayer expects.
  const defaultYear = currentTaxableYearPh();
  const phMonth = Number(todayIsoPh().slice(5, 7)); // 1..12
  const defaultQuarter = Math.ceil(phMonth / 3) as 1 | 2 | 3 | 4;

  const year = parseInt(sp.year ?? String(defaultYear), 10);
  const qRaw = parseInt(sp.q ?? String(defaultQuarter), 10);

  // Q4 has no separate 1701Q — it is covered by the annual 1701A (due Apr 15)
  if (qRaw === 4) redirect("/filings/1701a");

  const quarter = ([1, 2, 3].includes(qRaw) ? qRaw : Math.min(defaultQuarter, 3)) as 1 | 2 | 3;

  const data = await loadWizardData(year, quarter);

  return <WizardClient data={data} />;
}
