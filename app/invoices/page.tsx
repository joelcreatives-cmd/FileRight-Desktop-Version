import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { phpFormat, dateLong } from "@/lib/format";
import { BookOpen, CheckCircle2, XCircle, Circle, Info } from "lucide-react";
import { IssueInvoiceDialog } from "./issue-invoice-dialog";
import { VoidDialog } from "./void-dialog";
import { LogPaymentButton } from "./log-payment-button";

export const dynamic = "force-dynamic";

const BOOKLETS = 10;
const PER_BOOKLET = 50;

async function loadPage() {
  const [invoices, clients, profile] = await Promise.all([
    prisma.serviceInvoice.findMany({ orderBy: { serial: "asc" }, include: { client: true, payments: { select: { id: true } } } }),
    prisma.client.findMany({ orderBy: { name: "asc" } }),
    prisma.taxpayerProfile.findFirst(),
  ]);

  const bySerial = new Map(invoices.map((i) => [i.serial, i]));
  const issued = invoices.filter((i) => i.status === "issued");
  const voided = invoices.filter((i) => i.status === "void" || i.status === "cancelled");
  const unused = invoices.filter((i) => i.status === "unused");

  const nextUnused = unused[0] ?? null;

  return { bySerial, clients, issued, voided, unused, nextUnused, profile };
}

export default async function InvoicesPage() {
  const { bySerial, clients, issued, voided, unused, nextUnused, profile } = await loadPage();

  const serialStart = profile?.invoiceSerialStart ?? 1;
  const serialEnd = profile?.invoiceSerialEnd ?? BOOKLETS * PER_BOOKLET;
  const totalSerials = serialEnd - serialStart + 1;
  const perBooklet = PER_BOOKLET;
  const numBooklets = Math.ceil(totalSerials / perBooklet);

  const booklets = Array.from({ length: numBooklets }, (_, bi) => {
    const start = serialStart + bi * perBooklet;
    const end = Math.min(start + perBooklet - 1, serialEnd);
    const count = end - start + 1;
    const serials = Array.from({ length: count }, (_, j) => {
      const n = start + j;
      return String(n).padStart(4, "0");
    });
    const bookletIssued = serials.filter((s) => bySerial.get(s)?.status === "issued").length;
    const bookletVoid = serials.filter(
      (s) => bySerial.get(s)?.status === "void" || bySerial.get(s)?.status === "cancelled"
    ).length;
    return { bookletNo: bi + 1, start, end, serials, bookletIssued, bookletVoid };
  });

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Service Invoices</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Non-VAT bound book
            {profile && ` · ATP serials ${String(profile.invoiceSerialStart).padStart(4, "0")}–${String(profile.invoiceSerialEnd).padStart(4, "0")}`}
            {profile?.rdoCode && ` · RDO ${profile.rdoCode}`}
          </p>
        </div>
        {nextUnused && (
          <IssueInvoiceDialog
            nextSerial={nextUnused.serial}
            clients={clients.map((c) => ({ id: c.id, name: c.name, country: c.country }))}
          />
        )}
      </div>

      {/* Workflow reminder */}
      <div className="rounded-lg border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40 px-4 py-3">
        <div className="flex gap-3 items-start">
          <Info className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
          <div className="text-sm text-blue-700 dark:text-blue-300">
            <p className="font-medium mb-0.5">Issue the BIR Service Invoice when money arrives in your bank — not when you send your custom invoice to the client.</p>
            <p className="text-xs text-blue-600 dark:text-blue-400">
              Date = date PHP was credited to your account &nbsp;·&nbsp; Amount = PHP you received &nbsp;·&nbsp; After filling the physical book, log the payment under Income and link it to this serial.
            </p>
          </div>
        </div>
      </div>

      {/* Book stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatTile
          label="Total serials"
          value={String(
            profile
              ? profile.invoiceSerialEnd - profile.invoiceSerialStart + 1
              : BOOKLETS * PER_BOOKLET
          )}
          icon={BookOpen}
        />
        <StatTile label="Issued" value={String(issued.length)} icon={CheckCircle2} tone="green" />
        <StatTile label="Voided" value={String(voided.length)} icon={XCircle} tone="red" />
        <StatTile
          label="Remaining"
          value={String(unused.length)}
          icon={Circle}
          hint={nextUnused ? `Next: ${nextUnused.serial}` : "Book exhausted — renew ATP"}
        />
      </div>

      {/* Issued invoices table */}
      {issued.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Issued invoices</CardTitle>
            <CardDescription>All serials in &ldquo;issued&rdquo; status, newest first.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="text-left text-muted-foreground text-xs">
                <tr>
                  <th className="pb-2 font-medium">Serial</th>
                  <th className="pb-2 font-medium">Date</th>
                  <th className="pb-2 font-medium">Client</th>
                  <th className="pb-2 font-medium">Description</th>
                  <th className="pb-2 font-medium text-right">Amount</th>
                  <th className="pb-2 font-medium text-center">Payment</th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody>
                {[...issued].reverse().map((inv) => {
                  const paid = inv.payments.length > 0;
                  return (
                    <tr key={inv.serial} className="border-t">
                      <td className="py-2 font-mono text-xs">{inv.serial}</td>
                      <td className="py-2 text-muted-foreground">
                        {inv.issuedAt ? dateLong(inv.issuedAt) : "—"}
                      </td>
                      <td className="py-2">{inv.client?.name ?? "—"}</td>
                      <td className="py-2 text-muted-foreground">{inv.description ?? "—"}</td>
                      <td className="py-2 text-right font-mono">
                        {inv.amountPHP != null ? phpFormat(inv.amountPHP) : "—"}
                      </td>
                      <td className="py-2 text-center">
                        {paid ? (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Logged
                          </span>
                        ) : (
                          <LogPaymentButton
                            serial={inv.serial}
                            clientId={inv.clientId ?? undefined}
                            amountPHP={inv.amountPHP ?? undefined}
                            issuedAt={inv.issuedAt?.toISOString().slice(0, 10) ?? undefined}
                            clients={clients.map((c) => ({
                              id: c.id,
                              name: c.name,
                              country: c.country,
                              defaultCurrency: c.defaultCurrency,
                            }))}
                          />
                        )}
                      </td>
                      <td className="py-2 pl-4 text-right">
                        <VoidDialog serial={inv.serial} paid={paid} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          </CardContent>
        </Card>
      )}

      {/* Booklet grid */}
      <div>
        <h2 className="text-sm font-medium text-muted-foreground mb-4">
          Booklet inventory
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {booklets.map((b) => {
            const allUnused = b.bookletIssued === 0 && b.bookletVoid === 0;
            return (
              <Card key={b.bookletNo} className="overflow-hidden">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">
                      Booklet {b.bookletNo}
                    </CardTitle>
                    <span className="text-xs text-muted-foreground font-mono">
                      {String(b.start).padStart(4, "0")} – {String(b.end).padStart(4, "0")}
                    </span>
                  </div>
                  <div className="flex gap-2 text-xs">
                    {b.bookletIssued > 0 && (
                      <span className="text-green-600">{b.bookletIssued} issued</span>
                    )}
                    {b.bookletVoid > 0 && (
                      <span className="text-red-500">{b.bookletVoid} voided</span>
                    )}
                    {allUnused && (
                      <span className="text-muted-foreground">Unused</span>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <div
                    className="grid gap-1"
                    style={{ gridTemplateColumns: "repeat(10, minmax(0, 1fr))" }}
                  >
                    {b.serials.map((serial) => {
                      const inv = bySerial.get(serial);
                      const status = inv?.status ?? "unused";
                      return (
                        <SerialDot key={serial} serial={serial} status={status} />
                      );
                    })}
                  </div>
                  <div className="flex gap-3 mt-3 text-[10px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-2 rounded-full bg-green-500" />
                      Issued
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-2 rounded-full bg-muted-foreground/30" />
                      Unused
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-2 rounded-full bg-red-400" />
                      Void
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function SerialDot({ serial, status }: { serial: string; status: string }) {
  const color =
    status === "issued"
      ? "bg-green-500"
      : status === "void" || status === "cancelled"
        ? "bg-red-400"
        : "bg-muted-foreground/20";

  return (
    <div
      className={`h-4 w-full rounded-sm ${color} cursor-default`}
      title={`${serial} · ${status}`}
    />
  );
}

function StatTile({
  label,
  value,
  icon: Icon,
  tone = "default",
  hint,
}: {
  label: string;
  value: string;
  icon: typeof BookOpen;
  tone?: "default" | "green" | "red";
  hint?: string;
}) {
  const colorClass =
    tone === "green"
      ? "text-green-600"
      : tone === "red"
        ? "text-red-500"
        : "text-foreground";
  return (
    <Card>
      <CardContent className="pt-4 pb-4">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs text-muted-foreground">{label}</span>
          <Icon className={`h-4 w-4 ${colorClass}`} />
        </div>
        <div className={`text-2xl font-semibold font-mono tabular-nums ${colorClass}`}>{value}</div>
        {hint && <div className="text-xs text-muted-foreground mt-0.5">{hint}</div>}
      </CardContent>
    </Card>
  );
}
