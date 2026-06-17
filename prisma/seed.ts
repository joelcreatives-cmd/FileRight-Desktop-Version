/**
 * Seed the database with demo data so a fresh clone can be explored without
 * having to register the taxpayer manually. All values below are placeholders —
 * replace them through the Settings page (or by editing this file) with your
 * real COR / bookkeeper data before running `npm run seed` locally.
 *
 * Run: npx tsx prisma/seed.ts
 *
 * Idempotent: re-running clears profile/invoices/payments/expenses/filings/deadlines
 * and reseeds. Vault and ImportBatch are left alone.
 */

import { PrismaClient } from "../app/generated/prisma/client.js";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateIncomeTaxDeadlines } from "../lib/bir/deadlines.js";
import { computeQuarterly } from "../lib/tax/eight-percent.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = path.resolve(__dirname, "..", "dev.db");
const adapter = new PrismaBetterSqlite3({ url: dbPath });
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("Clearing seedable tables...");
  await prisma.deadline.deleteMany({});
  await prisma.filing.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.serviceInvoice.deleteMany({});
  await prisma.expense.deleteMany({});
  await prisma.project.deleteMany({});
  await prisma.client.deleteMany({});
  await prisma.taxpayerProfile.deleteMany({});

  console.log("Seeding TaxpayerProfile (placeholder — edit Settings to update)...");
  await prisma.taxpayerProfile.create({
    data: {
      tin: "000-000-000-00000",
      branchCode: "00000",
      fullName: "DELA CRUZ, JUAN P.",
      tradeName: "JUAN DELA CRUZ",
      rdoCode: "000",
      rdoName: "RDO No. 000 - Sample Region",
      registeredAddress: "123 Sample Street, Sample City, Philippines",
      taxpayerType: "PROFESSIONAL_IN_GENERAL",
      psicCode: "74909",
      lineOfBusiness: "Freelance Professional",
      registrationDate: new Date("2025-01-01"),
      regime: "EIGHT_PERCENT",
      corCorrected: false,
      vatRegistered: false,
      invoiceSerialStart: 1,
      invoiceSerialEnd: 500,
    },
  });

  console.log("Seeding demo clients...");
  const demoUS = await prisma.client.create({
    data: { name: "Acme US Corp.", country: "USA", defaultCurrency: "USD" },
  });
  const demoUK = await prisma.client.create({
    data: { name: "Globex UK Ltd.", country: "UK", defaultCurrency: "GBP" },
  });
  const demoLocal = await prisma.client.create({
    data: { name: "Local Studio PH", country: "PH", defaultCurrency: "PHP" },
  });

  console.log("Seeding 500 service invoice slots (0001–0500)...");
  const invoiceData = Array.from({ length: 500 }, (_, i) => {
    const serialNum = i + 1;
    return {
      serial: String(serialNum).padStart(4, "0"),
      bookletNo: Math.ceil(serialNum / 50),
      status: "unused",
    };
  });
  await prisma.serviceInvoice.createMany({ data: invoiceData });

  console.log("Marking sample invoices 0001–0005 as issued (TY 2025 demo)...");
  const issued: Array<{
    serial: string;
    issuedAt: Date;
    clientId: string;
    description: string;
    amountPHP: number;
  }> = [
    { serial: "0001", issuedAt: new Date("2025-10-06"), clientId: demoUS.id, description: "Professional services", amountPHP: 100_000 },
    { serial: "0002", issuedAt: new Date("2025-10-07"), clientId: demoUK.id, description: "Professional services", amountPHP: 200_000 },
    { serial: "0003", issuedAt: new Date("2025-11-06"), clientId: demoUS.id, description: "Professional services", amountPHP: 10_000 },
    { serial: "0004", issuedAt: new Date("2025-11-27"), clientId: demoLocal.id, description: "Professional services", amountPHP: 75_000 },
    { serial: "0005", issuedAt: new Date("2025-12-01"), clientId: demoUK.id, description: "Professional services", amountPHP: 50_000 },
  ];

  for (const inv of issued) {
    await prisma.serviceInvoice.update({
      where: { serial: inv.serial },
      data: {
        status: "issued",
        issuedAt: inv.issuedAt,
        clientId: inv.clientId,
        description: inv.description,
        amountPHP: inv.amountPHP,
      },
    });

    // Cash-basis: payment date = issue date for the demo records.
    await prisma.payment.create({
      data: {
        receivedAt: inv.issuedAt,
        clientId: inv.clientId,
        grossForeign: inv.amountPHP,
        currency: "PHP",
        fxRate: 1,
        fxRateSource: "MANUAL",
        fxRateDate: inv.issuedAt,
        grossPHP: inv.amountPHP,
        invoiceSerial: inv.serial,
        notes: "Demo seed entry",
      },
    });
  }

  console.log("Seeding demo TY 2025 expenses...");
  await prisma.expense.createMany({
    data: [
      {
        occurredAt: new Date("2025-11-17"),
        payee: "Sample Bookkeeping Services",
        payeeAddress: "Sample City, Philippines",
        payeeTin: "000-000-000-00000",
        category: "OTHER_SERVICES",
        description: "Bookkeeping assistance",
        amountPHP: 1_500.0,
        orInvoiceNo: "0001",
      },
      {
        occurredAt: new Date("2025-11-27"),
        payee: "Sample Courier Co.",
        payeeAddress: "Sample City, Philippines",
        payeeTin: "000-000-000-00000",
        category: "TRANSPORTATION",
        description: "Delivery fee",
        amountPHP: 200.0,
      },
    ],
  });

  console.log("Generating demo filings (TY 2025)...");
  const ty25 = computeQuarterly({ q1: 0, q2: 0, q3: 0, q4: 435_000 });

  // Q3 1701Q for TY 2025: covers Jul–Sep, no income, no-payment return.
  await prisma.filing.create({
    data: {
      form: "1701Q",
      taxableYear: 2025,
      quarter: 3,
      periodStart: new Date("2025-07-01"),
      periodEnd: new Date("2025-09-30"),
      dueDate: new Date("2025-11-15"),
      taxDuePHP: 0,
      status: "filed",
      notes: "Demo no-payment return.",
    },
  });

  // 1701A for TY 2025 — demo unpaid filing
  await prisma.filing.create({
    data: {
      form: "1701A",
      taxableYear: 2025,
      periodStart: new Date("2025-01-01"),
      periodEnd: new Date("2025-12-31"),
      dueDate: new Date("2026-04-15"),
      taxDuePHP: ty25.taxDue,
      status: "filed",
      notes: "TY 2025 annual return — demo, pending payment recording.",
    },
  });

  console.log("Generating Deadlines for TY 2025 + TY 2026...");
  const allDeadlines = [
    ...generateIncomeTaxDeadlines(2025),
    ...generateIncomeTaxDeadlines(2026),
  ];
  for (const d of allDeadlines) {
    await prisma.deadline.create({
      data: {
        kind: d.kind,
        label: d.label + ` (TY ${d.taxableYear})`,
        dueDate: d.effectiveDate,
        status: "upcoming",
      },
    });
  }

  console.log("Done.\n");
  console.log("Summary:");
  const profile = await prisma.taxpayerProfile.findFirst();
  const invoiceCount = await prisma.serviceInvoice.count({ where: { status: "issued" } });
  const paymentTotal = await prisma.payment.aggregate({ _sum: { grossPHP: true } });
  const expenseCount = await prisma.expense.count();
  const filingCount = await prisma.filing.count();
  const deadlineCount = await prisma.deadline.count();

  console.log("  Profile:", profile?.fullName, "TIN", profile?.tin, "regime", profile?.regime);
  console.log("  Issued invoices:", invoiceCount);
  console.log("  Total gross receipts (PHP):", paymentTotal._sum.grossPHP);
  console.log("  Expenses:", expenseCount);
  console.log("  Filings:", filingCount);
  console.log("  Deadlines:", deadlineCount);
  console.log("\nNote: All values are placeholders. Open the Settings page in the app and edit your tax flags + profile to reflect your actual COR.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
