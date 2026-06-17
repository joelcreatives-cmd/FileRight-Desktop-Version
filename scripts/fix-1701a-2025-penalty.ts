/**
 * One-off: align the 1701A TY 2025 Filing row with the actual MyEG-settled
 * total of ₱21,076. The DB was seeded with only the basic tax (₱13,570.86)
 * and zero penalty, so the MyEG guide shows the wrong total. This script
 * sets compromisePHP = ₱7,505.14 so basic + compromise = ₱21,076.
 *
 * Run once with:  npx tsx scripts/fix-1701a-2025-penalty.ts
 */

import { PrismaClient } from "../app/generated/prisma/client.js";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.resolve(__dirname, "..", "dev.db");
const adapter = new PrismaBetterSqlite3({ url: dbPath });
const prisma = new PrismaClient({ adapter });

async function main() {
  const existing = await prisma.filing.findFirst({
    where: { form: "1701A", taxableYear: 2025 },
  });
  if (!existing) {
    console.log("No 1701A TY 2025 filing in DB — nothing to fix.");
    return;
  }

  const targetTotal = 21_076;
  const basic = existing.taxDuePHP ?? 0;
  const newCompromise = Math.max(0, Math.round((targetTotal - basic) * 100) / 100);

  await prisma.filing.update({
    where: { id: existing.id },
    data: {
      compromisePHP: newCompromise,
      surchargePHP: 0,
      interestPHP: 0,
      notes:
        "TY 2025 annual return. Filed late; BIR-computed total ₱21,076 (basic ₱13,570.86 + ₱7,505.14 penalty). Pending payment recording.",
    },
  });

  console.log(`Updated 1701A TY 2025: total now ₱${(basic + newCompromise).toFixed(2)}.`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
