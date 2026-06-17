/**
 * POST /api/reset
 *
 * Wipes ALL taxpayer data and (optionally) reseeds the database with demo data.
 * Destructive — guarded by:
 *   1. A literal confirmation phrase in the request body
 *   2. A backup-acknowledged flag (forces the client to walk the user through it)
 *
 * What's wiped:
 *   - Every row in every Prisma table
 *   - Every file under data/vault/
 *
 * What survives:
 *   - The Prisma schema itself (no migrations are rolled back)
 *   - Files outside data/vault/ (e.g. data/imports/, scripts/, etc.)
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { z } from "zod/v4";
import { readdir, unlink, stat } from "fs/promises";
import { join } from "path";
import { spawn } from "child_process";
import { dataDir, isPackagedDesktop } from "@/lib/app-paths";

export const dynamic = "force-dynamic";

const CONFIRMATION_PHRASE = "DELETE ALL MY DATA";

const schema = z.object({
  confirmation: z.literal(CONFIRMATION_PHRASE, {
    error: `You must type "${CONFIRMATION_PHRASE}" exactly to confirm.`,
  }),
  backupAcknowledged: z.literal(true, {
    error: "You must acknowledge that you have downloaded a backup.",
  }),
  reseed: z.boolean().default(false),
});

async function wipeVaultDirectory(): Promise<{ filesDeleted: number; errors: string[] }> {
  const vaultDir = join(dataDir(), "vault");
  const errors: string[] = [];
  let filesDeleted = 0;

  try {
    const entries = await readdir(vaultDir);
    for (const name of entries) {
      const fullPath = join(vaultDir, name);
      try {
        const s = await stat(fullPath);
        if (s.isFile()) {
          await unlink(fullPath);
          filesDeleted++;
        }
      } catch (err) {
        errors.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } catch (err) {
    // ENOENT is fine — directory may not exist yet
    if (err instanceof Error && "code" in err && err.code !== "ENOENT") {
      errors.push(`vault dir: ${err.message}`);
    }
  }

  return { filesDeleted, errors };
}

async function wipeAllTables(): Promise<void> {
  // Delete in dependency order: children first, then parents.
  // ImportBatch/Filing have child relations so they must precede Deadline/Expense/Payment.
  await prisma.deadline.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.expense.deleteMany({});
  await prisma.importBatch.deleteMany({});
  await prisma.serviceInvoice.deleteMany({});
  await prisma.project.deleteMany({});
  await prisma.withholdingCertificate.deleteMany({});
  await prisma.client.deleteMany({});
  await prisma.filing.deleteMany({});
  await prisma.vaultDocument.deleteMany({});
  await prisma.contribution.deleteMany({});
  await prisma.fxRate.deleteMany({});
  await prisma.deadlineOverride.deleteMany({});
  await prisma.advisorArtifact.deleteMany({});
  await prisma.taxpayerProfile.deleteMany({});
}

async function runSeedScript(): Promise<{ ok: boolean; output: string }> {
  // The desktop build ships no source/`tsx`/Prisma CLI, so the demo-data seed
  // script cannot run. The wipe still succeeded; the user sets up their profile
  // in Settings. (Dev mode keeps the original behaviour.)
  if (isPackagedDesktop()) {
    return {
      ok: false,
      output:
        "Re-seeding with demo data isn't available in the desktop app. Your data was cleared — open Settings to set up your taxpayer profile.",
    };
  }
  return new Promise((resolve) => {
    const proc = spawn(
      process.platform === "win32" ? "npx.cmd" : "npx",
      ["tsx", "prisma/seed.ts"],
      { cwd: process.cwd(), shell: false }
    );
    let output = "";
    proc.stdout.on("data", (d) => { output += d.toString(); });
    proc.stderr.on("data", (d) => { output += d.toString(); });
    proc.on("close", (code) => {
      resolve({ ok: code === 0, output });
    });
    proc.on("error", (err) => {
      resolve({ ok: false, output: `spawn error: ${err.message}` });
    });
  });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid confirmation payload" },
      { status: 422 }
    );
  }

  const { reseed } = parsed.data;

  try {
    await wipeAllTables();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: `Database wipe failed: ${msg}` },
      { status: 500 }
    );
  }

  const vaultResult = await wipeVaultDirectory();

  let reseedResult: { ok: boolean; output: string } | null = null;
  if (reseed) {
    reseedResult = await runSeedScript();
  }

  return NextResponse.json({
    ok: true,
    tablesWiped: true,
    vaultFilesDeleted: vaultResult.filesDeleted,
    vaultErrors: vaultResult.errors,
    reseeded: reseedResult?.ok ?? false,
    reseedOutput: reseedResult?.output,
  });
}
