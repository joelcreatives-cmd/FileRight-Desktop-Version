import { prisma } from "@/lib/db";
import { classifyDeadline, filterByRegistration } from "@/lib/bir/deadlines";
import { incomeTaxDeadlines } from "@/lib/rules/deadlines-server";
import { AlertTriangle, Clock, Shield } from "lucide-react";
import { phpFormat, currentTaxableYearPh } from "@/lib/format";

export async function StatusBar() {
  const today = new Date();
  // PH wall-clock taxable year (avoids a year-early roll after ~4pm PH on Dec 31).
  const ty = currentTaxableYearPh();

  const profile = await prisma.taxpayerProfile.findFirst();
  const ytdGross = await prisma.payment.aggregate({
    _sum: { grossPHP: true },
    where: {
      receivedAt: { gte: new Date(Date.UTC(ty, 0, 1)) },
    },
  });

  const regDate = profile?.registrationDate ?? new Date();

  const [filedReturns, overdueFilings] = await Promise.all([
    prisma.filing.findMany({ where: { status: { in: ["filed", "amended"] } } }),
    prisma.filing.findMany({ where: { status: "overdue" }, orderBy: { dueDate: "asc" } }),
  ]);

  const filedKey = new Set(
    filedReturns.map((f) => `${f.form}-${f.taxableYear}-${f.quarter ?? 0}`)
  );

  // Upcoming deadlines (or overdue) — find the most-pressing one.
  const deadlines = filterByRegistration(
    [
      ...incomeTaxDeadlines(ty - 1),
      ...incomeTaxDeadlines(ty),
      ...incomeTaxDeadlines(ty + 1),
    ],
    regDate
  ).filter((d) => {
    const key = `${d.form}-${d.taxableYear}-${d.quarter ?? 0}`;
    return !filedKey.has(key);
  });

  const classified = deadlines
    .map((d) => ({ d, c: classifyDeadline(d, today) }))
    .filter((x) => x.c.bucket !== "FUTURE" || x.c.daysUntil <= 90)
    .sort((a, b) => a.c.daysUntil - b.c.daysUntil);

  const next = classified[0];
  const overdueCount = overdueFilings.length;

  const gross = ytdGross._sum.grossPHP ?? 0;

  return (
    <header className="flex h-14 items-center gap-6 border-b px-6 text-sm bg-background">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Clock className="h-3.5 w-3.5" />
        <span className="font-medium text-foreground">
          {next ? next.d.label : "No upcoming deadline"}
        </span>
        {next && (
          <span
            className={
              next.c.bucket === "OVERDUE"
                ? "text-destructive"
                : next.c.bucket === "T_3" || next.c.bucket === "TODAY"
                ? "text-amber-500"
                : "text-muted-foreground"
            }
          >
            {next.c.bucket === "OVERDUE"
              ? `overdue ${Math.abs(next.c.daysUntil)}d`
              : next.c.daysUntil === 0
              ? "today"
              : `in ${next.c.daysUntil}d`}
          </span>
        )}
      </div>

      <div className="hidden lg:flex items-center gap-2 text-muted-foreground">
        <span>YTD {ty} gross</span>
        <span className="font-mono text-foreground">{phpFormat(gross)}</span>
      </div>

      {overdueCount > 0 && (
        <div className="flex items-center gap-1.5 text-destructive">
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>{overdueCount} overdue filing{overdueCount === 1 ? "" : "s"}</span>
        </div>
      )}

      {profile && !profile.corCorrected && (
        <div className="ml-auto flex items-center gap-1.5 text-amber-500">
          <Shield className="h-3.5 w-3.5" />
          <span>COR correction pending (1905)</span>
        </div>
      )}
    </header>
  );
}
