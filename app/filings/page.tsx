import Link from "next/link";
import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { phpFormat, dateLong, monoNumber, currentTaxableYearPh } from "@/lib/format";
import { FileText, AlertTriangle, Wand2 } from "lucide-react";
import { classifyDeadline, filterByPeriodEnded } from "@/lib/bir/deadlines";
import { incomeTaxDeadlines } from "@/lib/rules/deadlines-server";

export const dynamic = "force-dynamic";

const STATUS_CONFIG: Record<string, { label: string; variant: "destructive" | "secondary" | "outline" | "default" }> = {
  overdue: { label: "Overdue", variant: "destructive" },
  pending: { label: "Pending", variant: "secondary" },
  filed: { label: "Filed", variant: "outline" },
  amended: { label: "Amended", variant: "outline" },
};

export default async function FilingsPage() {
  const today = new Date();
  const ty = currentTaxableYearPh();

  const [filings, profile] = await Promise.all([
    prisma.filing.findMany({ orderBy: [{ taxableYear: "desc" }, { quarter: "asc" }] }),
    prisma.taxpayerProfile.findFirst(),
  ]);
  const rdoLabel = profile?.rdoCode ? `RDO ${profile.rdoCode}` : "your RDO";

  const overdue = filings.filter((f) => f.status === "overdue");

  // Upcoming unfiled deadlines (show wizard buttons for these).
  // Only include returns whose underlying tax period has already ended —
  // you can't file Q2 1701Q while you're still inside Q2.
  const filedKey = new Set(filings.filter((f) => f.status !== "overdue").map((f) => `${f.form}-${f.taxableYear}-${f.quarter ?? 0}`));
  const allDeadlines = filterByPeriodEnded(
    [
      ...incomeTaxDeadlines(ty - 1),
      ...incomeTaxDeadlines(ty),
      ...incomeTaxDeadlines(ty + 1),
    ],
    today
  );
  const upcoming1701Q = allDeadlines
    .filter((d) => d.form === "1701Q" && !filedKey.has(`${d.form}-${d.taxableYear}-${d.quarter ?? 0}`))
    .map((d) => ({ d, c: classifyDeadline(d, today) }))
    .filter((x) => x.c.daysUntil >= -180 && x.c.daysUntil <= 180)
    .sort((a, b) => a.c.daysUntil - b.c.daysUntil)
    .slice(0, 4);
  const upcoming1701A = allDeadlines
    .filter((d) => d.form === "1701A" && !filedKey.has(`${d.form}-${d.taxableYear}-0`))
    .map((d) => ({ d, c: classifyDeadline(d, today) }))
    .filter((x) => x.c.daysUntil >= -180 && x.c.daysUntil <= 180)
    .sort((a, b) => a.c.daysUntil - b.c.daysUntil)
    .slice(0, 2);

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">BIR Forms</h1>
          <p className="text-muted-foreground text-sm mt-1">
            1701Q quarterly · 1701A annual · Filed via eBIRForms
          </p>
        </div>
      </div>

      {/* Unfiled deadline quick-launch cards */}
      {(upcoming1701Q.length > 0 || upcoming1701A.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {upcoming1701A.map(({ d, c }) => (
            <Card
              key={`1701A-${d.taxableYear}`}
              className={c.daysUntil < 0 ? "border-red-400/40" : c.daysUntil <= 7 ? "border-amber-400/40" : "border-blue-400/30"}
            >
              <CardContent className="pt-4 pb-4 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-semibold">1701A Annual TY {d.taxableYear}</span>
                    <Badge
                      variant={c.daysUntil < 0 ? "destructive" : c.daysUntil <= 7 ? "secondary" : "outline"}
                      className="text-[10px] py-0"
                    >
                      {c.daysUntil < 0 ? `${Math.abs(c.daysUntil)}d late` : c.daysUntil === 0 ? "today" : `${c.daysUntil}d`}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">Due {dateLong(d.effectiveDate)}</p>
                </div>
                <Link href={`/filings/1701a?year=${d.taxableYear}`}>
                  <Button size="sm" variant={c.daysUntil < 0 ? "destructive" : "default"} className="gap-1.5 shrink-0">
                    <Wand2 className="h-3.5 w-3.5" />
                    File now
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ))}
          {upcoming1701Q.map(({ d, c }) => (
            <Card
              key={`${d.taxableYear}-${d.quarter}`}
              className={c.daysUntil < 0 ? "border-red-400/40" : c.daysUntil <= 7 ? "border-amber-400/40" : ""}
            >
              <CardContent className="pt-4 pb-4 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-semibold">1701Q Q{d.quarter} TY {d.taxableYear}</span>
                    <Badge
                      variant={c.daysUntil < 0 ? "destructive" : c.daysUntil <= 7 ? "secondary" : "outline"}
                      className="text-[10px] py-0"
                    >
                      {c.daysUntil < 0 ? `${Math.abs(c.daysUntil)}d late` : c.daysUntil === 0 ? "today" : `${c.daysUntil}d`}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">Due {dateLong(d.effectiveDate)}</p>
                </div>
                <Link href={`/filings/1701q?year=${d.taxableYear}&q=${d.quarter}`}>
                  <Button size="sm" variant={c.daysUntil < 0 ? "destructive" : "default"} className="gap-1.5 shrink-0">
                    <Wand2 className="h-3.5 w-3.5" />
                    File now
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {overdue.length > 0 && (
        <Card className="border-red-500/40 bg-red-500/5">
          <CardHeader>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-500" />
              <CardTitle className="text-base text-red-600">
                {overdue.length} overdue filing{overdue.length === 1 ? "" : "s"}
              </CardTitle>
            </div>
            <CardDescription>Resolve at {rdoLabel} to stop the penalty clock.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {overdue.map((f) => {
              const penalty = f.surchargePHP + f.interestPHP + f.compromisePHP;
              return (
                <div key={f.id} className="border rounded-lg p-4 bg-background">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-medium">
                        Form {f.form} — TY {f.taxableYear}
                        {f.quarter ? ` Q${f.quarter}` : " Annual"}
                      </div>
                      <div className="text-sm text-muted-foreground mt-0.5">
                        Due {dateLong(f.dueDate)}
                      </div>
                      {f.notes && (
                        <div className="text-xs text-muted-foreground mt-1">{f.notes}</div>
                      )}
                    </div>
                    <div className={`text-right ${monoNumber}`}>
                      <div className="font-semibold text-red-600">
                        {phpFormat(f.taxDuePHP + penalty)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        base {phpFormat(f.taxDuePHP)} + penalty {phpFormat(penalty)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-muted-foreground border-t pt-3">
                    <div>Surcharge: {phpFormat(f.surchargePHP)}</div>
                    <div>Interest: {phpFormat(f.interestPHP)}</div>
                    <div>Compromise: {phpFormat(f.compromisePHP)}</div>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All filings</CardTitle>
        </CardHeader>
        <CardContent>
          {filings.length === 0 ? (
            <p className="text-sm text-muted-foreground">No filings recorded.</p>
          ) : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="text-left text-muted-foreground text-xs">
                <tr>
                  <th className="pb-2 font-medium">Form</th>
                  <th className="pb-2 font-medium">Period</th>
                  <th className="pb-2 font-medium">Due</th>
                  <th className="pb-2 font-medium">Filed</th>
                  <th className="pb-2 font-medium text-right">Tax Due</th>
                  <th className="pb-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filings.map((f) => {
                  const cfg = STATUS_CONFIG[f.status] ?? { label: f.status, variant: "outline" as const };
                  return (
                    <tr key={f.id} className="border-t">
                      <td className="py-2 font-medium">
                        {f.form}
                        {f.quarter ? <span className="text-muted-foreground"> Q{f.quarter}</span> : ""}
                      </td>
                      <td className="py-2 text-muted-foreground">TY {f.taxableYear}</td>
                      <td className="py-2 text-muted-foreground">{dateLong(f.dueDate)}</td>
                      <td className="py-2 text-muted-foreground">
                        {f.filedAt ? dateLong(f.filedAt) : "—"}
                      </td>
                      <td className={`py-2 text-right ${monoNumber}`}>
                        {phpFormat(f.taxDuePHP)}
                      </td>
                      <td className="py-2 pl-3">
                        <Badge variant={cfg.variant}>{cfg.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
