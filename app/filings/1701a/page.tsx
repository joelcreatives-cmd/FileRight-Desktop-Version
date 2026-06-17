import { prisma } from "@/lib/db";
import { classifyDeadline } from "@/lib/bir/deadlines";
import { incomeTaxDeadlines } from "@/lib/rules/deadlines-server";
import { estimatePenalty } from "@/lib/bir/penalties";
import { ANNUAL_DEDUCTION_PHP, computeEightPercentOnYtd } from "@/lib/tax/eight-percent";
import { WizardClient1701A } from "./wizard-client";

export const dynamic = "force-dynamic";

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export default async function Page1701A({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const { year: yearRaw } = await searchParams;
  const today = new Date();
  const currentYear = today.getUTCFullYear();

  // Default to the most recently completed taxable year
  let year = yearRaw ? parseInt(yearRaw, 10) : currentYear - 1;
  if (isNaN(year) || year < 2020 || year > currentYear) {
    year = currentYear - 1;
  }

  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year + 1, 0, 1));

  const [profile, payments, quarterlyFilings, overrides, certs] = await Promise.all([
    prisma.taxpayerProfile.findFirst(),
    prisma.payment.findMany({
      where: { receivedAt: { gte: yearStart, lt: yearEnd } },
      orderBy: { receivedAt: "asc" },
    }),
    // Q1, Q2, Q3 filed 1701Qs for this year (to get prior quarterly tax paid)
    prisma.filing.findMany({
      where: { form: "1701Q", taxableYear: year, quarter: { in: [1, 2, 3] } },
    }),
    prisma.deadlineOverride.findMany({
      where: { form: "1701A", taxableYear: year },
    }),
    // CWT certificates for the full year
    prisma.withholdingCertificate.findMany({
      where: { periodTo: { gte: yearStart, lt: yearEnd } },
    }),
  ]);

  const mixedIncome = profile?.mixedIncomeEarner ?? false;

  // Compute annual gross split by quarter
  const qGross: [number, number, number, number] = [0, 0, 0, 0];
  for (const p of payments) {
    const month = p.receivedAt.getUTCMonth(); // 0–11
    const qIdx = Math.floor(month / 3) as 0 | 1 | 2 | 3;
    qGross[qIdx] += p.grossPHP;
  }
  const annualGross = round2(qGross.reduce((s, v) => s + v, 0));
  const taxableBase = mixedIncome
    ? annualGross
    : Math.max(0, round2(annualGross - ANNUAL_DEDUCTION_PHP));
  const annualTaxDue = round2(computeEightPercentOnYtd(annualGross, mixedIncome));

  // Prior quarterly payments actually filed
  const q1Paid = quarterlyFilings.find((f) => f.quarter === 1)?.taxDuePHP ?? 0;
  const q2Paid = quarterlyFilings.find((f) => f.quarter === 2)?.taxDuePHP ?? 0;
  const q3Paid = quarterlyFilings.find((f) => f.quarter === 3)?.taxDuePHP ?? 0;
  const priorQuarterlyPaid = round2(q1Paid + q2Paid + q3Paid);

  // Total CWT credited across the year (from all 2307s)
  const totalCwt = round2(certs.reduce((s, c) => s + c.taxWithheldPHP, 0));

  const totalCredits = round2(priorQuarterlyPaid + totalCwt);
  const taxPayable = Math.max(0, round2(annualTaxDue - totalCredits));
  const overpayment = Math.max(0, round2(totalCredits - annualTaxDue));

  // Deadline
  const deadlines = incomeTaxDeadlines(year);
  let annualDeadline = deadlines.find((d) => d.form === "1701A") ?? null;
  if (annualDeadline && overrides.length > 0) {
    annualDeadline = {
      ...annualDeadline,
      effectiveDate: overrides[0].overrideDate,
      overrideReason: overrides[0].reason,
    };
  }
  const deadlineClassified = annualDeadline
    ? classifyDeadline(annualDeadline, today)
    : null;

  // Penalty (only when past deadline). EOPT-reduced for Micro/Small (default).
  const penalty =
    annualDeadline && deadlineClassified && deadlineClassified.daysUntil < 0
      ? estimatePenalty(taxPayable, annualDeadline.effectiveDate, {
          paymentDate: today,
          isMicroSmall: !profile?.vatRegistered,
        })
      : null;

  // Already filed?
  const alreadyFiled = await prisma.filing.findFirst({
    where: { form: "1701A", taxableYear: year, quarter: null },
    select: { id: true, status: true },
  });

  const data = {
    profile: profile
      ? {
          tin: profile.tin,
          fullName: profile.fullName,
          registeredAddress: profile.registeredAddress,
          rdoCode: profile.rdoCode,
          rdoName: profile.rdoName,
          regime: profile.regime,
        }
      : null,
    year,
    annualGross,
    qGross: qGross.map(round2) as [number, number, number, number],
    taxableBase,
    annualTaxDue,
    q1Paid,
    q2Paid,
    q3Paid,
    priorQuarterlyPaid,
    totalCwt,
    mixedIncome,
    taxPayable,
    overpayment,
    noPayment: taxPayable === 0,
    deadline: annualDeadline
      ? { effectiveDate: annualDeadline.effectiveDate, label: annualDeadline.label }
      : null,
    deadlineClassified,
    penalty,
    alreadyFiled: alreadyFiled
      ? { id: alreadyFiled.id, status: alreadyFiled.status }
      : null,
  };

  return (
    <div className="max-w-4xl mx-auto py-8 px-4">
      <WizardClient1701A data={data} />
    </div>
  );
}
