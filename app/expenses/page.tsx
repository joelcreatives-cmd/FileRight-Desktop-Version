import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { phpFormat, dateLong, monoNumber } from "@/lib/format";
import { AddExpenseDialog } from "./add-expense-dialog";
import { ExpenseDeleteButton } from "./delete-button";
import { EXPENSE_CAT_LABEL } from "@/lib/categories";
import { Receipt } from "lucide-react";

export const dynamic = "force-dynamic";

async function loadPage() {
  const today = new Date();
  const ty = today.getUTCFullYear();

  const expenses = await prisma.expense.findMany({ orderBy: { occurredAt: "desc" } });

  const byYear = new Map<number, typeof expenses>();
  for (const e of expenses) {
    const yr = e.occurredAt.getUTCFullYear();
    if (!byYear.has(yr)) byYear.set(yr, []);
    byYear.get(yr)!.push(e);
  }

  return { expenses, byYear, ty };
}

export default async function ExpensesPage() {
  const { expenses, byYear, ty } = await loadPage();

  const years = [...byYear.keys()].sort((a, b) => b - a);

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Expenses</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Bookkeeping only — not deductible under 8% regime · 10-year retention required
          </p>
        </div>
        <AddExpenseDialog />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">TY {ty} expenses</span>
              <Receipt className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-semibold ${monoNumber}`}>
              {phpFormat(
                (byYear.get(ty) ?? []).reduce((s, e) => s + e.amountPHP, 0)
              )}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {(byYear.get(ty) ?? []).length} transactions
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <span className="text-xs text-muted-foreground">Total all years</span>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-semibold ${monoNumber}`}>
              {phpFormat(expenses.reduce((s, e) => s + e.amountPHP, 0))}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {expenses.length} transactions
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <span className="text-xs text-muted-foreground">Note on deductibility</span>
          </CardHeader>
          <CardContent>
            <div className="text-sm">
              Under <span className="font-medium">8% regime</span>, only the ₱250k annual deduction
              applies. Expenses are tracked for bookkeeping and audit purposes only.
            </div>
          </CardContent>
        </Card>
      </div>

      {years.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No expenses logged. Click <strong>Add Expense</strong> to record the first.
          </CardContent>
        </Card>
      ) : (
        years.map((yr) => {
          const yExpenses = byYear.get(yr)!;
          const total = yExpenses.reduce((s, e) => s + e.amountPHP, 0);

          // Group by category for summary
          const byCat = new Map<string, number>();
          for (const e of yExpenses) {
            byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amountPHP);
          }

          return (
            <Card key={yr}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">TY {yr}</CardTitle>
                  <Badge variant="outline" className={monoNumber}>
                    {phpFormat(total)}
                  </Badge>
                </div>
                <CardDescription>
                  {yExpenses.length} expense{yExpenses.length === 1 ? "" : "s"} ·{" "}
                  {[...byCat.keys()]
                    .map((c) => `${EXPENSE_CAT_LABEL.get(c) ?? c} ${phpFormat(byCat.get(c)!)}`)
                    .join(" · ")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto"><table className="w-full text-sm">
                  <thead className="text-left text-muted-foreground text-xs">
                    <tr>
                      <th className="pb-2 font-medium">Date</th>
                      <th className="pb-2 font-medium">Payee</th>
                      <th className="pb-2 font-medium">Category</th>
                      <th className="pb-2 font-medium">OR / Inv #</th>
                      <th className="pb-2 font-medium text-right">Amount</th>
                      <th className="pb-2 w-10" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {yExpenses.map((e) => (
                      <tr key={e.id} className="border-t">
                        <td className="py-2 text-muted-foreground whitespace-nowrap">
                          {dateLong(e.occurredAt)}
                        </td>
                        <td className="py-2">
                          <div>{e.payee}</div>
                          {e.payeeTin && (
                            <div className="text-[10px] text-muted-foreground font-mono">
                              TIN {e.payeeTin}
                            </div>
                          )}
                        </td>
                        <td className="py-2">
                          <Badge variant="outline" className="text-xs">
                            {EXPENSE_CAT_LABEL.get(e.category) ?? e.category}
                          </Badge>
                        </td>
                        <td className="py-2 font-mono text-xs text-muted-foreground">
                          {e.orInvoiceNo ?? "—"}
                        </td>
                        <td className={`py-2 text-right ${monoNumber}`}>
                          {phpFormat(e.amountPHP)}
                        </td>
                        <td className="py-2 pl-2 text-right">
                          <ExpenseDeleteButton id={e.id} payee={e.payee} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2">
                      <td colSpan={4} className="py-2 text-xs text-muted-foreground">Total</td>
                      <td className={`py-2 text-right font-semibold ${monoNumber}`}>
                        {phpFormat(total)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table></div>
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}
