/**
 * GET /api/backup
 *
 * Streams a JSON snapshot of every Prisma table for off-site retention.
 * BIR requires retention of books and supporting documents for at least
 * 10 years (RR 5-2014). Store the resulting file off-machine.
 *
 * Note: this exports DB rows only. Vault attachments (PDFs, images) live in
 * `data/vault/` and must be backed up separately by zipping the directory.
 */

import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const [
    taxpayerProfiles,
    clients,
    projects,
    payments,
    serviceInvoices,
    expenses,
    filings,
    deadlines,
    vaultDocuments,
    importBatches,
    contributions,
    fxRates,
    deadlineOverrides,
    withholdingCertificates,
    advisorArtifacts,
  ] = await Promise.all([
    prisma.taxpayerProfile.findMany(),
    prisma.client.findMany(),
    prisma.project.findMany(),
    prisma.payment.findMany(),
    prisma.serviceInvoice.findMany(),
    prisma.expense.findMany(),
    prisma.filing.findMany(),
    prisma.deadline.findMany(),
    prisma.vaultDocument.findMany(),
    prisma.importBatch.findMany(),
    prisma.contribution.findMany(),
    prisma.fxRate.findMany(),
    prisma.deadlineOverride.findMany(),
    prisma.withholdingCertificate.findMany(),
    prisma.advisorArtifact.findMany(),
  ]);

  const payload = {
    schema: "bir-tax-app-backup-v1",
    exportedAt: new Date().toISOString(),
    note: "Vault attachments are stored separately under data/vault/ and are not included in this JSON. Back up that directory alongside this file.",
    tables: {
      taxpayerProfiles,
      clients,
      projects,
      payments,
      serviceInvoices,
      expenses,
      filings,
      deadlines,
      vaultDocuments,
      importBatches,
      contributions,
      fxRates,
      deadlineOverrides,
      withholdingCertificates,
      advisorArtifacts,
    },
  };

  // Pretty-printed for human inspection; JSON.stringify replacer keeps Date as ISO string.
  const body = JSON.stringify(payload, null, 2);

  const today = new Date().toISOString().slice(0, 10);
  const profile = taxpayerProfiles[0];
  const tinSlug = profile?.tin ? profile.tin.replace(/[^0-9-]/g, "") : "TAXPAYER";
  const filename = `bir-tax-backup-${tinSlug}-${today}.json`;

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
