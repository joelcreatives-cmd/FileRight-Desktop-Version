// Build-time: produce build-resources/template.db — the SQLite database the
// Electron main process copies into the user's data dir on first launch.
//
// Schema is derived straight from prisma/schema.prisma (the source of truth) via
// `prisma migrate diff --from-empty --to-schema`. The lone committed migration is
// stale (the project evolved via `prisma db push`), so diffing the datamodel is
// the only way to get the current schema.
//
// We then seed a starter TaxpayerProfile + the 500-slot Service Invoice book —
// the desktop equivalent of `npm run seed`, minus the demo clients/payments. The
// web app has no in-app profile-creation flow, so without this a fresh install
// would have no profile and most pages would show an empty state.
//
// Dates are written in the exact text shape Prisma's better-sqlite3 adapter uses
// (`YYYY-MM-DDTHH:mm:ss.SSS+00:00`) so the app reads them back correctly, and ids
// are explicit TEXT values (the cuid() default is applied by Prisma, not SQL).

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { root, cli, node } from "./_tools.mjs";

const outDir = path.join(root, "build-resources");
const dbFile = path.join(outDir, "template.db");
const sqlFile = path.join(outDir, "schema.sql");

/** Prisma stores DateTime as ISO text with a +00:00 offset (not "Z"). */
const iso = (d) => new Date(d).toISOString().replace("Z", "+00:00");

fs.mkdirSync(outDir, { recursive: true });
for (const f of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`, sqlFile]) fs.rmSync(f, { force: true });

console.log("• Generating full-schema SQL from prisma/schema.prisma …");
node(cli.prisma, ["migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script", "-o", sqlFile]);

const sql = fs.readFileSync(sqlFile, "utf8");
if (!/CREATE TABLE/i.test(sql)) throw new Error("Generated schema SQL contains no CREATE TABLE statements — aborting.");

console.log("• Applying schema + seeding starter profile and invoice book …");
const db = new Database(dbFile);
db.pragma("journal_mode = DELETE"); // never ship a -wal/-shm sidecar
db.exec(sql);

const now = iso(new Date());

// Starter profile — placeholder COR data the user updates (election flags via
// Settings). Mirrors the web app's seed; booleans/displayMode/etc. take schema
// defaults. createdAt/updatedAt are set explicitly to avoid SQL CURRENT_TIMESTAMP
// (which uses a different text shape than Prisma expects).
db.prepare(
  `INSERT INTO TaxpayerProfile
     (id, tin, branchCode, fullName, tradeName, rdoCode, rdoName, registeredAddress,
      taxpayerType, psicCode, lineOfBusiness, registrationDate, regime,
      corCorrected, vatRegistered, invoiceSerialStart, invoiceSerialEnd, createdAt, updatedAt)
   VALUES (@id,@tin,@branchCode,@fullName,@tradeName,@rdoCode,@rdoName,@registeredAddress,
      @taxpayerType,@psicCode,@lineOfBusiness,@registrationDate,@regime,
      @corCorrected,@vatRegistered,@invoiceSerialStart,@invoiceSerialEnd,@createdAt,@updatedAt)`
).run({
  id: "tpl-profile",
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
  registrationDate: iso("2025-01-01"),
  regime: "EIGHT_PERCENT",
  corCorrected: 0,
  vatRegistered: 0,
  invoiceSerialStart: 1,
  invoiceSerialEnd: 500,
  createdAt: now,
  updatedAt: now,
});

// The pre-printed bound Service Invoice book (0001–0500), all unused.
const insInv = db.prepare(
  `INSERT INTO ServiceInvoice (id, serial, bookletNo, status, createdAt, updatedAt)
   VALUES (?,?,?,?,?,?)`
);
db.transaction(() => {
  for (let n = 1; n <= 500; n++) {
    const serial = String(n).padStart(4, "0");
    insInv.run(`tpl-inv-${serial}`, serial, Math.ceil(n / 50), "unused", now, now);
  }
})();

const tables = db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().n;
const invoices = db.prepare("SELECT count(*) AS n FROM ServiceInvoice").get().n;
const profiles = db.prepare("SELECT count(*) AS n FROM TaxpayerProfile").get().n;
db.close();
fs.rmSync(sqlFile, { force: true });

console.log(`✓ template.db — ${tables} tables, ${profiles} profile, ${invoices} invoice slots, ${fs.statSync(dbFile).size} bytes`);
