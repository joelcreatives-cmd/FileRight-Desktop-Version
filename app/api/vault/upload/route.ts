/**
 * POST /api/vault/upload
 * Saves a document to disk and creates a VaultDocument record.
 * If the same file (by SHA-256) already exists, returns 409.
 *
 * Special behaviour for type === "SERVICE_INVOICE":
 *   If invoiceSerial is provided and the ServiceInvoice has a known amount + client,
 *   a Payment record is automatically created so the income is counted in tax computation.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import crypto from "crypto";
import { VAULT_DOC_TYPES } from "@/lib/vault-types";
import { dataDir } from "@/lib/app-paths";

const VAULT_DIR = join(dataDir(), "vault");
const MAX_VAULT_FILE_SIZE = 50 * 1024 * 1024; // 50 MB
const ALLOWED_TYPES = new Set(VAULT_DOC_TYPES.map(([t]) => t));
const ALLOWED_EXTENSIONS = new Set([
  "pdf", "jpg", "jpeg", "png", "webp", "heic", "heif", "gif",
]);

export async function POST(req: NextRequest): Promise<NextResponse> {
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const file = formData.get("file") as File | null;
  const type = formData.get("type") as string | null;
  const notes = formData.get("notes") as string | null;
  const issuedAt = formData.get("issuedAt") as string | null;
  const expiresAt = formData.get("expiresAt") as string | null;
  const invoiceSerial = formData.get("invoiceSerial") as string | null;

  if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 });
  if (!type) return NextResponse.json({ error: "No document type selected" }, { status: 400 });
  if (!ALLOWED_TYPES.has(type)) {
    return NextResponse.json({ error: "Unknown document type" }, { status: 400 });
  }
  if (file.size > MAX_VAULT_FILE_SIZE) {
    return NextResponse.json({ error: "File too large (max 50 MB)" }, { status: 413 });
  }

  const ext = file.name.includes(".")
    ? file.name.split(".").pop()!.toLowerCase()
    : "bin";
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return NextResponse.json({ error: `Unsupported file type: .${ext}` }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");

  // Duplicate guard
  const existing = await prisma.vaultDocument.findFirst({ where: { sha256 } });
  if (existing) {
    return NextResponse.json(
      { error: "This exact file is already in the vault", duplicate: true, existingId: existing.id },
      { status: 409 }
    );
  }

  // Persist to disk
  await mkdir(VAULT_DIR, { recursive: true });
  const savedName = `${Date.now()}-${sha256.slice(0, 8)}.${ext}`;
  await writeFile(join(VAULT_DIR, savedName), buffer);

  const doc = await prisma.vaultDocument.create({
    data: {
      type,
      filename: file.name,
      filePath: `vault/${savedName}`,
      sha256,
      notes: notes || undefined,
      issuedAt: issuedAt ? new Date(issuedAt) : undefined,
      expiresAt: expiresAt ? new Date(expiresAt) : undefined,
    },
  });

  // Side-effects
  let paymentLogged = false;

  if (type === "COR_CORRECTED") {
    await prisma.taxpayerProfile.updateMany({ data: { corCorrected: true } });
  }

  if (type === "SERVICE_INVOICE" && invoiceSerial) {
    // Load the ServiceInvoice to get amount, client, date
    const inv = await prisma.serviceInvoice.findUnique({
      where: { serial: invoiceSerial },
      include: { payments: { select: { id: true } } },
    });

    if (inv && inv.amountPHP != null && inv.clientId && inv.payments.length === 0) {
      // Use the invoice's issuedAt as payment date (user confirmed this = PHP credit date)
      const receivedAt = inv.issuedAt ?? new Date();

      await prisma.payment.create({
        data: {
          receivedAt,
          clientId: inv.clientId,
          grossForeign: inv.amountPHP,
          currency: "PHP",
          fxRate: 1,
          fxRateSource: "SERVICE_INVOICE",
          fxRateDate: receivedAt,
          grossPHP: inv.amountPHP,
          bankFeesPHP: 0,
          invoiceSerial: inv.serial,
          notes: `Auto-logged from vault upload of Service Invoice ${inv.serial}`,
        },
      });

      paymentLogged = true;
    }
  }

  return NextResponse.json({
    id: doc.id,
    filename: doc.filename,
    type: doc.type,
    paymentLogged,
  });
}
