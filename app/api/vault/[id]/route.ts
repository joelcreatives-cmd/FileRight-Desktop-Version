/**
 * DELETE /api/vault/[id]
 * Removes a vault document from disk and the database.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { unlink } from "fs/promises";
import { join } from "path";
import { dataDir } from "@/lib/app-paths";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await params;

  const doc = await prisma.vaultDocument.findUnique({ where: { id } });
  if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Remove from disk (best-effort — continue if already missing)
  try {
    await unlink(join(dataDir(), doc.filePath));
  } catch {
    // file may already be gone
  }

  await prisma.vaultDocument.delete({ where: { id } });

  // Sync profile only if no other COR_CORRECTED document remains.
  if (doc.type === "COR_CORRECTED") {
    const remaining = await prisma.vaultDocument.count({
      where: { type: "COR_CORRECTED" },
    });
    if (remaining === 0) {
      await prisma.taxpayerProfile.updateMany({ data: { corCorrected: false } });
    }
  }

  return NextResponse.json({ ok: true });
}
