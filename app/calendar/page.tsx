import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  classifyDeadline,
  filterByRegistration,
  applyOverrides,
} from "@/lib/bir/deadlines";
import { incomeTaxDeadlines } from "@/lib/rules/deadlines-server";
import { dateLong } from "@/lib/format";
import { DeadlineOverrideDialog } from "@/components/deadline-override-dialog";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const today = new Date();
  const ty = today.getUTCFullYear();

  const [profile, filedReturns, overrides] = await Promise.all([
    prisma.taxpayerProfile.findFirst(),
    prisma.filing.findMany({ where: { status: { in: ["filed", "amended"] } } }),
    prisma.deadlineOverride.findMany(),
  ]);

  const regDate = profile?.registrationDate ?? new Date();
  const filedKey = new Set(
    filedReturns.map((f) => `${f.form}-${f.taxableYear}-${f.quarter ?? 0}`)
  );

  const rawDeadlines = filterByRegistration(
    [
      ...incomeTaxDeadlines(ty - 1),
      ...incomeTaxDeadlines(ty),
      ...incomeTaxDeadlines(ty + 1),
    ],
    regDate
  ).filter((d) => !filedKey.has(`${d.form}-${d.taxableYear}-${d.quarter ?? 0}`));

  const deadlines = applyOverrides(rawDeadlines, overrides);

  const overrideMap = new Map(
    overrides.map((o) => [`${o.form}-${o.taxableYear}-${o.quarter}`, o])
  );

  const classified = deadlines
    .map((d) => ({ d, c: classifyDeadline(d, today) }))
    .filter((x) => x.c.daysUntil >= -180 && x.c.daysUntil <= 365)
    .sort((a, b) => a.c.daysUntil - b.c.daysUntil);

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Calendar</h1>
        <p className="text-muted-foreground text-sm mt-1">
          BIR income tax filing deadlines · Rolled to next business day per holiday schedule ·
          Use &ldquo;BIR extended?&rdquo; to apply RMC deadline extensions
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Upcoming deadlines</CardTitle>
          <CardDescription>
            Reminders at T-30, T-14, T-3, and on the day. Click &ldquo;BIR extended?&rdquo; on any
            row to set an override date when BIR issues an extension via RMC.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {classified.map(({ d, c }) => {
              const quarter = d.quarter ?? 0;
              const ovKey = `${d.form}-${d.taxableYear}-${quarter}`;
              const ov = overrideMap.get(ovKey);
              const isOverridden = Boolean(ov);
              const isRolled =
                !isOverridden &&
                d.statutoryDate.getTime() !== d.effectiveDate.getTime();

              return (
                <li
                  key={d.kind + d.taxableYear + quarter}
                  className="flex items-center justify-between py-4 gap-4"
                >
                  {/* Left: deadline info */}
                  <div className="min-w-0">
                    <div className="font-medium text-sm">
                      {d.label}{" "}
                      <span className="text-muted-foreground font-normal">
                        Taxable Year {d.taxableYear}
                        {quarter > 0 ? ` Q${quarter}` : ""}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2 flex-wrap">
                      <span>Due {dateLong(d.effectiveDate)}</span>
                      {isRolled && (
                        <span className="italic">
                          (rolled from {dateLong(d.statutoryDate)})
                        </span>
                      )}
                      {isOverridden && ov && (
                        <span className="text-primary font-medium">
                          Extended per {ov.reason}
                          <span className="text-muted-foreground font-normal ml-1">
                            (was {dateLong(d.statutoryDate)})
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right: badge + override button */}
                  <div className="flex items-center gap-2 shrink-0">
                    <DeadlineOverrideDialog
                      form={d.form ?? ""}
                      taxableYear={d.taxableYear}
                      quarter={quarter}
                      label={d.label}
                      currentDate={ov ? ov.overrideDate.toISOString().slice(0, 10) : undefined}
                      currentReason={ov?.reason}
                    />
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
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
