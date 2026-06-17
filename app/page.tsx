import { prisma } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  computeQuarterly,
  ANNUAL_DEDUCTION_PHP,
  VAT_THRESHOLD_PHP,
} from "@/lib/tax/eight-percent";
import { bucketCwtByQuarter } from "@/lib/tax/cwt-buckets";
import { classifyDeadline, filterByRegistration, filterByPeriodEnded } from "@/lib/bir/deadlines";
import { incomeTaxDeadlines } from "@/lib/rules/deadlines-server";
import { phpFormat, dateLong, monoNumber, currentTaxableYearPh } from "@/lib/format";
import { getRegimeLabel } from "@/lib/profile-utils";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Receipt,
  TrendingUp,
  FileWarning,
} from "lucide-react";

export const dynamic = "force-dynamic";

async function loadDashboard() {
  const profile = await prisma.taxpayerProfile.findFirst();

  const today = new Date();
  // Use PH wall time to decide "current year" — the server clock may be UTC,
  // which flips the year ~8 hours before the taxpayer's calendar does.
  const ty = currentTaxableYearPh();
  const tyStart = new Date(Date.UTC(ty, 0, 1));
  const tyEnd = new Date(Date.UTC(ty + 1, 0, 1));

  const ytdPayments = await prisma.payment.findMany({
    where: { receivedAt: { gte: tyStart, lt: tyEnd } },
    orderBy: { receivedAt: "asc" },
  });

  const q = { q1: 0, q2: 0, q3: 0, q4: 0 } as Record<"q1" | "q2" | "q3" | "q4", number>;
  for (const p of ytdPayments) {
    const month = p.receivedAt.getUTCMonth();
    if (month <= 2) q.q1 += p.grossPHP;
    else if (month <= 5) q.q2 += p.grossPHP;
    else if (month <= 8) q.q3 += p.grossPHP;
    else q.q4 += p.grossPHP;
  }

  // Pull CWT into the quarterly buckets so the dashboard's "tax due YTD" KPI is
  // net of withholding credits. Multi-quarter certificates are prorated by days.
  const ytdCerts = await prisma.withholdingCertificate.findMany({
    where: {
      OR: [
        { periodTo: { gte: tyStart, lt: tyEnd } },
        { periodFrom: { gte: tyStart, lt: tyEnd } },
      ],
    },
  });
  const cwtBuckets = bucketCwtByQuarter(ytdCerts, ty);
  const cwt = { q1: cwtBuckets[0], q2: cwtBuckets[1], q3: cwtBuckets[2], q4: cwtBuckets[3] };

  const ytdTax = computeQuarterly(q, {
    mixedIncome: profile?.mixedIncomeEarner ?? false,
    cwt,
  });

  const issuedInvoices = await prisma.serviceInvoice.count({ where: { status: "issued" } });
  const totalInvoices = await prisma.serviceInvoice.count();
  const remaining = totalInvoices - issuedInvoices;

  const [overdueFilings, filedReturns] = await Promise.all([
    prisma.filing.findMany({ where: { status: "overdue" }, orderBy: { dueDate: "asc" } }),
    prisma.filing.findMany({ where: { status: { in: ["filed", "amended"] } } }),
  ]);

  const filedKey = new Set(
    filedReturns.map((f) => `${f.form}-${f.taxableYear}-${f.quarter ?? 0}`)
  );

  const regDate = profile?.registrationDate ?? new Date();
  // Filter on both registration date AND whether the period has actually ended.
  // You can't file a return for a period that's still in progress.
  const allDeadlines = filterByPeriodEnded(
    filterByRegistration(
      [
        ...incomeTaxDeadlines(ty),
        ...incomeTaxDeadlines(ty + 1),
      ],
      regDate
    ),
    today
  )
    .filter((d) => !filedKey.has(`${d.form}-${d.taxableYear}-${d.quarter ?? 0}`))
    .map((d) => ({ d, c: classifyDeadline(d, today) }))
    .filter((x) => x.c.daysUntil >= -90 && x.c.daysUntil <= 90)
    .sort((a, b) => a.c.daysUntil - b.c.daysUntil)
    .slice(0, 5);

  const lyStart = new Date(Date.UTC(ty - 1, 0, 1));
  const lyEnd = new Date(Date.UTC(ty, 0, 1));
  const [lyPayments, vaultDocs] = await Promise.all([
    prisma.payment.aggregate({
      _sum: { grossPHP: true },
      where: { receivedAt: { gte: lyStart, lt: lyEnd } },
    }),
    prisma.vaultDocument.findMany({
      where: { type: { in: ["BOA_STAMP", "BIR_1905", "COR_CORRECTED"] } },
      select: { type: true },
    }),
  ]);

  const vaultTypes = new Set(vaultDocs.map((d) => d.type));

  return {
    profile,
    today,
    ty,
    ytdPayments,
    ytdGross: ytdTax.annualGross,
    ytdTax,
    mixedIncome: profile?.mixedIncomeEarner ?? false,
    issuedInvoices,
    totalInvoices,
    remaining,
    overdueFilings,
    allDeadlines,
    lyGross: lyPayments._sum.grossPHP ?? 0,
    boaStamped: vaultTypes.has("BOA_STAMP"),
    has1905: vaultTypes.has("BIR_1905"),
    hasCorrectedCor: vaultTypes.has("COR_CORRECTED"),
  };
}

export default async function DashboardPage() {
  const data = await loadDashboard();

  if (!data.profile) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center">
        <h1 className="text-2xl font-semibold mb-2">No taxpayer profile yet</h1>
        <p className="text-muted-foreground">
          Your taxpayer profile is missing. Restore a backup from Settings, or
          reinstall FileRight, to set it up again.
        </p>
      </div>
    );
  }

  const vatRunway = VAT_THRESHOLD_PHP - data.ytdGross;
  const vatProgress = Math.min(100, (data.ytdGross / VAT_THRESHOLD_PHP) * 100);

  // Annual 8% election reminder per RR 8-2018: the election must be confirmed
  // on the first quarterly return of the year (1701Q Q1, due May 15). Show a
  // gentle reminder from Jan 1 until the user has filed Q1 1701Q for the year.
  const phMonth = Number(data.today.toISOString().slice(5, 7));
  const q1Filed = data.allDeadlines.every(
    (x) => !(x.d.form === "1701Q" && x.d.quarter === 1 && x.d.taxableYear === data.ty)
  );
  const showElectionReminder = phMonth <= 5 && !q1Filed && data.profile.regime === "EIGHT_PERCENT";

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Today</h1>
          <p className="text-muted-foreground text-sm mt-1">
            {dateLong(data.today)} · TY {data.ty}
          </p>
        </div>
        <Badge variant="outline" className="text-xs">
          {getRegimeLabel(data.profile.regime)}
        </Badge>
      </div>

      {showElectionReminder && (
        <Card className="border-blue-500/30 bg-blue-500/5">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-blue-500" />
              <CardTitle className="text-base">
                Re-confirm 8% election on Q1 1701Q (TY {data.ty})
              </CardTitle>
            </div>
            <CardDescription>
              Per RR 8-2018, the 8% Income Tax option is elected annually. Tick the 8%
              box on your TY {data.ty} Q1 1701Q (due May 15) — that&apos;s how BIR knows
              you&apos;re staying on the regime this year. Skipping the box defaults you
              back to graduated rates + percentage tax for the whole year.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {data.overdueFilings.length > 0 && (
        <Card className="border-red-500/40 bg-red-500/5">
          <CardHeader>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-500" />
              <CardTitle className="text-base">
                {data.overdueFilings.length} overdue filing
                {data.overdueFilings.length === 1 ? "" : "s"}
              </CardTitle>
            </div>
            <CardDescription>
              Resolve at {data.profile.rdoCode ? `RDO ${data.profile.rdoCode}` : "your RDO"} to stop the interest clock.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.overdueFilings.map((f) => {
              const totalPenalty = f.surchargePHP + f.interestPHP + f.compromisePHP;
              return (
                <div
                  key={f.id}
                  className="flex items-center justify-between border rounded-lg p-3 bg-background"
                >
                  <div>
                    <div className="font-medium">
                      {f.form} — TY {f.taxableYear}
                      {f.quarter ? ` Q${f.quarter}` : " Annual"}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      Due {dateLong(f.dueDate)} · {f.notes ?? "Unfiled"}
                    </div>
                  </div>
                  <div className={`text-right ${monoNumber}`}>
                    <div className="font-semibold">{phpFormat(f.taxDuePHP + totalPenalty)}</div>
                    <div className="text-[10px] text-muted-foreground">
                      base {phpFormat(f.taxDuePHP)} + penalty {phpFormat(totalPenalty)}
                    </div>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi
          label={`YTD ${data.ty} Gross`}
          value={phpFormat(data.ytdGross)}
          icon={TrendingUp}
          hint={
            data.lyGross > 0
              ? `Last year TY ${data.ty - 1}: ${phpFormat(data.lyGross)}`
              : "First full year of records"
          }
        />
        <Kpi
          label="YTD Tax (8%)"
          value={phpFormat(data.ytdTax.taxDue)}
          icon={Receipt}
          hint={
            data.mixedIncome
              ? "Mixed-income: 8% × gross from peso 1 (no ₱250k allowance)"
              : `Allowance ${phpFormat(ANNUAL_DEDUCTION_PHP)} applied once per year` +
                (data.ytdTax.totalCwt > 0 ? ` · less ${phpFormat(data.ytdTax.totalCwt)} CWT` : "")
          }
        />
        <Kpi
          label="Service Invoices"
          value={`${data.issuedInvoices} / ${data.totalInvoices}`}
          icon={Receipt}
          hint={`${data.remaining} remaining in book`}
        />
        <Kpi
          label="VAT Runway"
          value={phpFormat(Math.max(0, vatRunway))}
          icon={vatProgress > 80 ? FileWarning : CheckCircle2}
          hint={`${vatProgress.toFixed(1)}% of ₱3M ceiling`}
          tone={vatProgress > 95 ? "red" : vatProgress > 80 ? "amber" : "default"}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Upcoming deadlines</CardTitle>
            <CardDescription>
              Income-tax cycle — weekend/holiday rolled to next business day.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {data.allDeadlines.map(({ d, c }) => (
                <li
                  key={d.kind + d.taxableYear + (d.quarter ?? 0)}
                  className="flex items-center justify-between border rounded-lg p-3"
                >
                  <div>
                    <div className="font-medium text-sm">
                      {d.label} (TY {d.taxableYear})
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {dateLong(d.effectiveDate)}
                      {d.statutoryDate.getTime() !== d.effectiveDate.getTime() && (
                        <span className="ml-1 italic">
                          (rolled from {dateLong(d.statutoryDate)})
                        </span>
                      )}
                    </div>
                  </div>
                  <Badge
                    variant={
                      c.bucket === "OVERDUE"
                        ? "destructive"
                        : c.bucket === "TODAY" || c.bucket === "T_3"
                          ? "secondary"
                          : "outline"
                    }
                  >
                    {c.bucket === "OVERDUE"
                      ? `${Math.abs(c.daysUntil)}d overdue`
                      : c.daysUntil === 0
                        ? "today"
                        : `in ${c.daysUntil}d`}
                  </Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Compliance status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <ChecklistRow
              ok={data.profile.corCorrected || data.hasCorrectedCor}
              label="COR correction (1905) — 8% checkbox"
              detail={
                data.profile.corCorrected || data.hasCorrectedCor
                  ? "Corrected COR on file in vault"
                  : data.has1905
                    ? "1905 filed — waiting for reprinted COR"
                    : "File 1905 at RDO 003 to fix BIR's encoding"
              }
            />
            <ChecklistRow
              ok={data.boaStamped}
              label={`Books of Accounts stamped at ${data.profile.rdoCode ? `RDO ${data.profile.rdoCode}` : "your RDO"}`}
              detail={
                data.boaStamped
                  ? "CRJ & CDJ stamp page on file in vault"
                  : "Upload the RDO stamp page to the Vault to confirm"
              }
            />
            <ChecklistRow ok={true} label="Service Invoice book (ATP)" detail="0001–0500 active" />
            <ChecklistRow ok={true} label="8% election declared on 1901" detail="Per taxpayer record" />
            {(!data.profile.corCorrected && !data.hasCorrectedCor) && (
              <>
                <Separator />
                <div className="text-xs text-muted-foreground leading-relaxed">
                  The COR shows the 8% checkbox marked No despite your 1901 election — a BIR
                  encoding error. File 1905 at RDO 003, then upload the corrected COR to the Vault.
                  File returns under 8% in the meantime.
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">YTD {data.ty} payments</CardTitle>
          <CardDescription>Payments recorded in your Cash Receipt Journal.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.ytdPayments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No payments recorded for {data.ty} yet.
            </p>
          ) : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="text-left text-muted-foreground text-xs">
                <tr>
                  <th className="pb-2 font-medium">Date</th>
                  <th className="pb-2 font-medium">Invoice</th>
                  <th className="pb-2 font-medium">Description</th>
                  <th className="pb-2 font-medium text-right">Amount (PHP)</th>
                </tr>
              </thead>
              <tbody>
                {data.ytdPayments.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="py-2 text-muted-foreground">{dateLong(p.receivedAt)}</td>
                    <td className="py-2 font-mono text-xs">{p.invoiceSerial ?? "—"}</td>
                    <td className="py-2">{p.notes ?? "Payment"}</td>
                    <td className={`py-2 text-right ${monoNumber}`}>{phpFormat(p.grossPHP)}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Kpi({
  label,
  value,
  icon: Icon,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  icon: typeof Receipt;
  hint?: string;
  tone?: "default" | "amber" | "red";
}) {
  const ringClass =
    tone === "red"
      ? "border-red-500/40 bg-red-500/5"
      : tone === "amber"
        ? "border-amber-500/40 bg-amber-500/5"
        : "";
  return (
    <Card className={ringClass}>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardDescription>{label}</CardDescription>
          <Icon className="h-4 w-4 text-muted-foreground" />
        </div>
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-semibold ${monoNumber}`}>{value}</div>
        {hint && <div className="text-xs text-muted-foreground mt-1">{hint}</div>}
      </CardContent>
    </Card>
  );
}

function ChecklistRow({
  ok,
  label,
  detail,
}: {
  ok: boolean;
  label: string;
  detail?: string;
}) {
  return (
    <div className="flex items-start gap-2">
      {ok ? (
        <CheckCircle2 className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
      ) : (
        <Clock className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
      )}
      <div className="flex-1">
        <div className="font-medium">{label}</div>
        {detail && <div className="text-xs text-muted-foreground">{detail}</div>}
      </div>
    </div>
  );
}
