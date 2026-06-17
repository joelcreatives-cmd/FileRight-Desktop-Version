import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { phpFormat, monoNumber, currentTaxableYearPh } from "@/lib/format";
import { computeQuarterly } from "@/lib/tax/eight-percent";
import { Wallet, TrendingUp, Receipt } from "lucide-react";
import { AddPaymentDialog } from "./add-payment-dialog";
import { YearFilter } from "./year-filter";

export const dynamic = "force-dynamic";

async function loadPage() {
  // Current year in Philippine wall time (UTC+8, no DST).
  const ty = currentTaxableYearPh();
  const tyStart = new Date(Date.UTC(ty, 0, 1));
  const tyEnd = new Date(Date.UTC(ty + 1, 0, 1));

  const [allPayments, clients, unpaidInvoices] = await Promise.all([
    prisma.payment.findMany({
      orderBy: { receivedAt: "desc" },
      include: { client: true, invoice: true },
    }),
    prisma.client.findMany({ orderBy: { name: "asc" } }),
    prisma.serviceInvoice.findMany({
      where: { status: "issued", payments: { none: {} } },
      select: { serial: true },
      orderBy: { serial: "asc" },
    }),
  ]);

  const ytdPayments = allPayments.filter(
    (p) => p.receivedAt >= tyStart && p.receivedAt < tyEnd
  );
  const ytdGross = ytdPayments.reduce((s, p) => s + p.grossPHP, 0);

  // Quarter breakdown for tax computation
  const q = { q1: 0, q2: 0, q3: 0, q4: 0 } as Record<"q1" | "q2" | "q3" | "q4", number>;
  for (const p of ytdPayments) {
    const m = p.receivedAt.getUTCMonth();
    if (m <= 2) q.q1 += p.grossPHP;
    else if (m <= 5) q.q2 += p.grossPHP;
    else if (m <= 8) q.q3 += p.grossPHP;
    else q.q4 += p.grossPHP;
  }
  const ytdTax = computeQuarterly(q);

  // Group all payments by year for the table
  const byYear = new Map<number, typeof allPayments>();
  for (const p of allPayments) {
    const yr = p.receivedAt.getUTCFullYear();
    if (!byYear.has(yr)) byYear.set(yr, []);
    byYear.get(yr)!.push(p);
  }

  const unpaidSerials = unpaidInvoices.map((i) => i.serial);

  return { allPayments, ytdPayments, ytdGross, ytdTax, q, byYear, clients, ty, unpaidSerials };
}

export default async function IncomePage() {
  const { allPayments, ytdGross, ytdTax, q, byYear, clients, ty, unpaidSerials } = await loadPage();

  const years = [...byYear.keys()].sort((a, b) => b - a);

  // Serialisable record for the client YearFilter component.
  // Keys are year strings; values are plain objects (no Date methods, no Prisma relations).
  type PaymentRow = {
    id: string;
    receivedAt: Date;
    clientId: string;
    clientName: string | null;
    invoiceSerial: string | null;
    currency: string;
    grossForeign: number;
    fxRate: number;
    grossPHP: number;
    notes: string | null;
  };
  const paymentsByYear: Record<string, PaymentRow[]> = {};
  for (const [yr, payments] of byYear) {
    paymentsByYear[String(yr)] = payments.map((p) => ({
      id: p.id,
      receivedAt: p.receivedAt,
      clientId: p.clientId,
      clientName: p.client?.name ?? null,
      invoiceSerial: p.invoiceSerial,
      currency: p.currency,
      grossForeign: p.grossForeign,
      fxRate: p.fxRate,
      grossPHP: p.grossPHP,
      notes: p.notes,
    }));
  }

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Income & FX</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Cash-basis · BSP reference rate conversion · TY {ty}
          </p>
        </div>
        <AddPaymentDialog
          clients={clients.map((c) => ({
            id: c.id,
            name: c.name,
            country: c.country,
            defaultCurrency: c.defaultCurrency,
          }))}
          unusedInvoiceSerials={unpaidSerials}
        />
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Kpi label={`TY ${ty} Gross`} value={phpFormat(ytdGross)} icon={TrendingUp} />
        <Kpi
          label={`TY ${ty} Tax (8%)`}
          value={phpFormat(ytdTax.taxDue)}
          icon={Receipt}
          hint={ytdTax.quarterly
            .map((qr) => `Q${qr.quarter} ₱${qr.taxPayable.toFixed(0)}`)
            .join(" · ")}
        />
        <Kpi label="Total payments logged" value={String(allPayments.length)} icon={Wallet} />
      </div>

      {/* Quarter breakdown */}
      {ytdGross > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">TY {ty} — Quarter breakdown</CardTitle>
            <CardDescription>
              8% tax on (YTD − ₱250,000 deduction), accumulated per quarter.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
              {ytdTax.quarterly.map((qr) => (
                <div key={qr.quarter} className="space-y-1 border rounded-md p-3">
                  <div className="text-xs text-muted-foreground">Q{qr.quarter}</div>
                  <div className={`font-semibold ${monoNumber}`}>
                    {phpFormat(
                      qr.quarter === 1
                        ? q.q1
                        : qr.quarter === 2
                          ? q.q2
                          : qr.quarter === 3
                            ? q.q3
                            : q.q4
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Tax due: <span className={monoNumber}>{phpFormat(qr.taxPayable)}</span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Payments — year-filtered table */}
      {years.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No payments logged yet. Click <strong>Add Payment</strong> to record your first.
          </CardContent>
        </Card>
      ) : (
        <YearFilter
          years={years}
          paymentsByYear={paymentsByYear}
          clients={clients.map((c) => ({
            id: c.id,
            name: c.name,
            country: c.country,
            defaultCurrency: c.defaultCurrency,
          }))}
          defaultYear={ty}
        />
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  icon: Icon,
  hint,
}: {
  label: string;
  value: string;
  icon: typeof Wallet;
  hint?: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">{label}</span>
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
