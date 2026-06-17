import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { phpFormat, dateLong, monoNumber } from "@/lib/format";
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Info,
  ExternalLink,
} from "lucide-react";
import { LogContributionButton } from "./log-dialog";
import { ContributionDeleteButton } from "./delete-button";

export const dynamic = "force-dynamic";

type Program = "SSS" | "PHILHEALTH" | "PAGIBIG";
type Contribution = Awaited<ReturnType<typeof loadContributions>>[number];

async function loadContributions() {
  return prisma.contribution.findMany({
    orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
  });
}

const PROGRAM_INFO: Record<Program, {
  label: string;
  color: string;
  bg: string;
  description: string;
  rateNote: string;
  registrationUrl: string;
  paymentUrl: string;
}> = {
  SSS: {
    label: "SSS",
    color: "text-blue-600",
    bg: "bg-blue-50",
    description: "Social Security System — retirement, sickness, maternity benefits.",
    rateNote: "Self-employed rate: 15% of MSC (Monthly Salary Credit). MSC range ₱5,000–₱35,000 (effective Jan 2025 per RA 11199). You pay both employee and employer shares. Verify the current schedule at my.sss.gov.ph.",
    registrationUrl: "https://www.sss.gov.ph/sss/main.jsp?pageid=623",
    paymentUrl: "https://www.sss.gov.ph/sss/main.jsp?pageid=624",
  },
  PHILHEALTH: {
    label: "PhilHealth",
    color: "text-green-600",
    bg: "bg-green-50",
    description: "Philippine Health Insurance Corporation — hospitalization coverage.",
    rateNote: "Self-employed rate: 5% of monthly income. Floor ₱500/mo (at ₱10,000 income); ceiling ₱5,000/mo (at ₱100,000 income). Paid quarterly. Verify at philhealth.gov.ph.",
    registrationUrl: "https://www.philhealth.gov.ph/services/ofwportal/",
    paymentUrl: "https://www.philhealth.gov.ph/services/payment/",
  },
  PAGIBIG: {
    label: "Pag-IBIG",
    color: "text-orange-600",
    bg: "bg-orange-50",
    description: "HDMF — housing loans and MP2 savings program.",
    rateNote: "Self-employed mandatory: 2% member share on Maximum Fund Salary of ₱10,000 = ₱200/month (per HDMF Circular 460, Feb 2024). Higher voluntary savings go through the MP2 program. Paid monthly. See hdmf.gov.ph for current schedule.",
    registrationUrl: "https://www.hdmf.gov.ph/index.php/membership/how-to-register",
    paymentUrl: "https://www.hdmf.gov.ph/index.php/home/payment",
  },
};

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export default async function ContributionsPage() {
  const contributions = await loadContributions();

  const byProgram = {
    SSS: contributions.filter((c) => c.program === "SSS"),
    PHILHEALTH: contributions.filter((c) => c.program === "PHILHEALTH"),
    PAGIBIG: contributions.filter((c) => c.program === "PAGIBIG"),
  };

  const totalPaid = contributions
    .filter((c) => c.status === "paid")
    .reduce((s, c) => s + c.amountPHP, 0);

  const hasAny = contributions.length > 0;

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">SSS / PhilHealth / Pag-IBIG</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Mandatory government contributions for self-employed professionals
          </p>
        </div>
        <LogContributionButton />
      </div>

      {/* Info banner */}
      <div className="rounded-lg border border-blue-300/40 bg-blue-50/40 p-4 flex items-start gap-3">
        <Info className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
        <div className="text-sm">
          <p className="font-medium text-blue-700 dark:text-blue-400">Not deductible, but mandatory</p>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            Under the 8% flat regime, government contributions do not reduce your taxable income.
            However, failing to register or remit will block loan applications, passport renewals,
            and government clearances. Register with each agency if you have not already done so.
          </p>
        </div>
      </div>

      {/* Program cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(["SSS", "PHILHEALTH", "PAGIBIG"] as Program[]).map((prog) => {
          const info = PROGRAM_INFO[prog];
          const recs = byProgram[prog];
          const paidCount = recs.filter((c) => c.status === "paid").length;
          const totalForProg = recs
            .filter((c) => c.status === "paid")
            .reduce((s, c) => s + c.amountPHP, 0);
          const hasOverdue = recs.some((c) => c.status === "overdue");

          return (
            <Card key={prog} className={hasOverdue ? "border-red-400/40" : ""}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className={`text-xs font-bold tracking-wide ${info.color}`}>{info.label}</div>
                  {hasOverdue && (
                    <Badge variant="destructive" className="text-[10px] py-0">overdue</Badge>
                  )}
                </div>
                <CardTitle className="text-base leading-snug">{info.description}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className={`rounded-md p-2.5 text-xs leading-relaxed ${info.bg} text-muted-foreground`}>
                  {info.rateNote}
                </div>
                {paidCount > 0 ? (
                  <div className="text-sm">
                    <span className="font-semibold">{phpFormat(totalForProg)}</span>
                    <span className="text-muted-foreground ml-1">paid ({paidCount} period{paidCount === 1 ? "" : "s"})</span>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No payments logged yet.</p>
                )}
                <div className="flex gap-2 flex-wrap">
                  <a
                    href={info.registrationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    Register <ExternalLink className="h-3 w-3" />
                  </a>
                  <span className="text-muted-foreground">·</span>
                  <a
                    href={info.paymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    Pay online <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Summary KPI */}
      {hasAny && (
        <div className="grid grid-cols-3 gap-4">
          {(["SSS", "PHILHEALTH", "PAGIBIG"] as Program[]).map((prog) => {
            const recs = byProgram[prog];
            const paid = recs
              .filter((c) => c.status === "paid")
              .reduce((s, c) => s + c.amountPHP, 0);
            return (
              <Card key={prog}>
                <CardContent className="pt-4 pb-4">
                  <div className="text-xs text-muted-foreground">{PROGRAM_INFO[prog].label} (total paid)</div>
                  <div className={`text-xl font-semibold mt-1 ${monoNumber}`}>{phpFormat(paid)}</div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Contribution ledger */}
      {!hasAny ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No contributions logged. Click <strong>Log Payment</strong> to record your first.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Contribution ledger</CardTitle>
            <CardDescription>
              {contributions.length} record{contributions.length === 1 ? "" : "s"} · Total paid {phpFormat(totalPaid)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="text-left text-muted-foreground text-xs">
                <tr>
                  <th className="pb-2 font-medium">Program</th>
                  <th className="pb-2 font-medium">Period</th>
                  <th className="pb-2 font-medium">Paid on</th>
                  <th className="pb-2 font-medium">PRN / Ref</th>
                  <th className="pb-2 font-medium text-right">Amount</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2"></th>
                </tr>
              </thead>
              <tbody>
                {contributions.map((c) => (
                  <ContributionRow key={c.id} c={c} />
                ))}
              </tbody>
            </table></div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ContributionRow({ c }: { c: Contribution }) {
  const statusIcon =
    c.status === "paid" ? (
      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
    ) : c.status === "overdue" ? (
      <AlertTriangle className="h-3.5 w-3.5 text-red-500" />
    ) : (
      <Clock className="h-3.5 w-3.5 text-amber-500" />
    );

  const ref = c.prn ? c.prn : c.paymentRef ? c.paymentRef : "—";

  return (
    <tr className="border-t">
      <td className="py-2 font-medium">
        {c.program === "PHILHEALTH" ? "PhilHealth" : c.program === "PAGIBIG" ? "Pag-IBIG" : "SSS"}
      </td>
      <td className="py-2 text-muted-foreground">
        {MONTHS[c.periodMonth - 1]} {c.periodYear}
      </td>
      <td className="py-2 text-muted-foreground">
        {c.paidAt ? dateLong(c.paidAt) : "—"}
      </td>
      <td className="py-2 text-muted-foreground font-mono text-xs">{ref}</td>
      <td className={`py-2 text-right font-semibold ${monoNumber}`}>
        {phpFormat(c.amountPHP)}
      </td>
      <td className="py-2 pl-2">
        <div className="flex items-center gap-1.5">
          {statusIcon}
          <span className="text-xs capitalize text-muted-foreground">{c.status}</span>
        </div>
      </td>
      <td className="py-2 pl-2">
        <ContributionDeleteButton id={c.id} />
      </td>
    </tr>
  );
}
