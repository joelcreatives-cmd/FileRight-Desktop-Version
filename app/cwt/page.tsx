/**
 * Creditable Withholding Tax (BIR Form 2307) ledger.
 *
 * 2307s are issued by payors (clients) who withheld income tax on payments they
 * made to this taxpayer. The taxpayer credits the withheld amount against tax
 * due on the corresponding 1701Q (with SAWT attachment) and reconciles annually
 * on the 1701A.
 */

import { prisma } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { phpFormat, dateLong, monoNumber, currentTaxableYearPh } from "@/lib/format";
import { ScrollText, Info } from "lucide-react";
import { LogCertificateButton } from "./log-dialog";
import { DeleteCertButton } from "./delete-button";
import { ExportSawtButton } from "./export-button";

export const dynamic = "force-dynamic";

export default async function CwtPage() {
  const ty = currentTaxableYearPh();
  const yearStart = new Date(Date.UTC(ty, 0, 1));
  const yearEnd = new Date(Date.UTC(ty + 1, 0, 1));

  const [certs, clients] = await Promise.all([
    prisma.withholdingCertificate.findMany({
      orderBy: [{ periodTo: "desc" }, { createdAt: "desc" }],
    }),
    prisma.client.findMany({ select: { id: true, name: true } }),
  ]);

  const clientMap = new Map(clients.map((c) => [c.id, c.name]));

  // Year-to-date totals
  const ytdCerts = certs.filter(
    (c) => c.periodTo >= yearStart && c.periodTo < yearEnd
  );
  const ytdTotalIncome = ytdCerts.reduce((s, c) => s + c.incomePaymentPHP, 0);
  const ytdTotalWithheld = ytdCerts.reduce((s, c) => s + c.taxWithheldPHP, 0);

  // Quarterly buckets for the YTD KPIs
  const quarters: Array<{ q: number; total: number }> = [1, 2, 3, 4].map((q) => {
    const qStart = new Date(Date.UTC(ty, (q - 1) * 3, 1));
    const qEnd = new Date(Date.UTC(ty, q * 3, 1));
    const total = certs
      .filter((c) => c.periodTo >= qStart && c.periodTo < qEnd)
      .reduce((s, c) => s + c.taxWithheldPHP, 0);
    return { q, total };
  });

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Creditable Withholding Tax</h1>
          <p className="text-muted-foreground text-sm mt-1">
            BIR Form 2307 — tax your clients withheld and remitted on your behalf
          </p>
        </div>
        <div className="flex gap-2">
          <ExportSawtButton currentYear={ty} />
          <LogCertificateButton clients={clients} />
        </div>
      </div>

      {/* Info banner */}
      <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-4 flex items-start gap-3">
        <Info className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
        <div className="text-sm">
          <p className="font-medium text-amber-700 dark:text-amber-400">Credit these against your 1701Q / 1701A</p>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            Each 2307 represents income tax your client (the &ldquo;withholding agent&rdquo;) already remitted to BIR on your behalf.
            The withheld amount is subtracted from your quarterly tax due via the SAWT attachment on the 1701Q.
            Common ATCs: <strong>WI010</strong> (5% professional fees), <strong>WI011</strong> (10% professional fees), <strong>WI100</strong> (income payments to contractors).
          </p>
        </div>
      </div>

      {/* YTD KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-4 pb-4">
            <div className="text-xs text-muted-foreground">Withheld YTD ({ty})</div>
            <div className={`text-2xl font-semibold mt-1 ${monoNumber}`}>{phpFormat(ytdTotalWithheld)}</div>
            <div className="text-xs text-muted-foreground mt-1">
              over {phpFormat(ytdTotalIncome)} in income payments
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <div className="text-xs text-muted-foreground">Certificates on file ({ty})</div>
            <div className={`text-2xl font-semibold mt-1 ${monoNumber}`}>{ytdCerts.length}</div>
            <div className="text-xs text-muted-foreground mt-1">
              {certs.length} total across all years
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4">
            <div className="text-xs text-muted-foreground mb-2">By quarter ({ty})</div>
            <div className="grid grid-cols-4 gap-2">
              {quarters.map(({ q, total }) => (
                <div key={q} className="text-center">
                  <div className="text-[10px] text-muted-foreground">Q{q}</div>
                  <div className={`text-xs font-semibold ${monoNumber}`}>{phpFormat(total)}</div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Ledger */}
      {certs.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            <ScrollText className="h-8 w-8 mx-auto mb-3 text-muted-foreground/50" />
            No 2307 certificates logged.
            <br />
            Click <strong>Log Certificate</strong> when a client sends you a 2307.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Certificate ledger</CardTitle>
            <CardDescription>
              {certs.length} certificate{certs.length === 1 ? "" : "s"} · YTD withheld {phpFormat(ytdTotalWithheld)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="text-left text-muted-foreground text-xs">
                <tr>
                  <th className="pb-2 font-medium">Payor</th>
                  <th className="pb-2 font-medium">Period</th>
                  <th className="pb-2 font-medium">ATC</th>
                  <th className="pb-2 font-medium text-right">Income</th>
                  <th className="pb-2 font-medium text-right">Withheld</th>
                  <th className="pb-2 font-medium">Ref</th>
                  <th className="pb-2 font-medium w-8"></th>
                </tr>
              </thead>
              <tbody>
                {certs.map((c) => (
                  <tr key={c.id} className="border-t">
                    <td className="py-2.5">
                      <div className="font-medium">{c.payorName}</div>
                      <div className="text-xs text-muted-foreground">
                        TIN {c.payorTin}
                        {c.clientId && clientMap.get(c.clientId) && ` · linked to ${clientMap.get(c.clientId)}`}
                      </div>
                    </td>
                    <td className="py-2.5 text-xs">
                      {dateLong(c.periodFrom)} – {dateLong(c.periodTo)}
                    </td>
                    <td className="py-2.5">
                      <span className="font-mono text-xs">{c.atc}</span>
                    </td>
                    <td className={`py-2.5 text-right ${monoNumber}`}>{phpFormat(c.incomePaymentPHP)}</td>
                    <td className={`py-2.5 text-right font-semibold ${monoNumber}`}>{phpFormat(c.taxWithheldPHP)}</td>
                    <td className="py-2.5 text-xs text-muted-foreground">{c.certificateRef ?? "—"}</td>
                    <td className="py-2.5">
                      <DeleteCertButton id={c.id} payorName={c.payorName} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
