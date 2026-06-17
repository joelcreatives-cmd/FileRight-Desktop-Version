import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { dateLong } from "@/lib/format";
import {
  CheckCircle2,
  Clock,
  FileText,
  ShieldAlert,
} from "lucide-react";
import { VaultUploadButton } from "./upload-dialog";
import { VAULT_DOC_TYPES } from "@/lib/vault-types";
import { VaultDeleteButton } from "./delete-button";
import { UploadShortcutClient } from "./upload-shortcut-client";

export const dynamic = "force-dynamic";

// Required documents that must be on file for full compliance
const REQUIRED_DOCS: Array<{
  type: string;
  label: string;
  description: string;
  urgent?: boolean;
}> = [
  {
    type: "BIR_1901",
    label: "BIR Form 1901",
    description: "Original stamped registration form (proof of 8% tick)",
  },
  {
    type: "COR",
    label: "Certificate of Registration (current)",
    description: "COR issued at registration — shows the 8% error to be corrected",
  },
  {
    type: "BIR_1905",
    label: "BIR Form 1905 — 8% correction",
    description: "Stamped acknowledgment from RDO 003 correcting the COR checkbox",
    urgent: true,
  },
  {
    type: "COR_CORRECTED",
    label: "Corrected COR",
    description: "Reprinted COR showing 8% option correctly marked",
    urgent: true,
  },
  {
    type: "ATP",
    label: "Authority to Print (ATP)",
    description: "ATP for service invoice booklets 0001–0500",
  },
  {
    type: "BOA_STAMP",
    label: "Books of Accounts — RDO stamp",
    description: "Stamping page from your bound CRJ/CDJ books, certified by RDO 003",
  },
];

type DocTypeLabel = string;
const TYPE_LABEL: Record<string, DocTypeLabel> = Object.fromEntries(
  VAULT_DOC_TYPES.map(([v, l]) => [v, l.split("—")[0].trim()])
);

export default async function VaultPage() {
  const [documents, profile] = await Promise.all([
    prisma.vaultDocument.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.taxpayerProfile.findFirst(),
  ]);

  const byType = new Map<string, typeof documents>();
  for (const doc of documents) {
    if (!byType.has(doc.type)) byType.set(doc.type, []);
    byType.get(doc.type)!.push(doc);
  }

  const presentTypes = new Set(documents.map((d) => d.type));
  const requiredPresent = REQUIRED_DOCS.filter((r) => presentTypes.has(r.type));
  const completeness = Math.round((requiredPresent.length / REQUIRED_DOCS.length) * 100);

  // Unique types in the vault (for grouping)
  const allTypes = [...byType.keys()];

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Vault</h1>
          <p className="text-muted-foreground text-sm mt-1">
            COR · ATP · 1905 · Books of Accounts stamp · Filing receipts
          </p>
        </div>
        <VaultUploadButton />
      </div>

      {/* Completeness meter */}
      <Card className={completeness === 100 ? "border-emerald-400/40 bg-emerald-50/40" : completeness < 50 ? "border-red-400/40 bg-red-50/40" : "border-amber-400/40 bg-amber-50/40"}>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className={`h-4 w-4 ${completeness === 100 ? "text-emerald-500" : completeness < 50 ? "text-destructive" : "text-amber-500"}`} />
              <CardTitle className="text-base">Required documents</CardTitle>
            </div>
            <Badge variant={completeness === 100 ? "outline" : "secondary"}>
              {requiredPresent.length} / {REQUIRED_DOCS.length} on file
            </Badge>
          </div>
          <CardDescription>
            These documents form your audit-defense binder. Upload each one as you obtain it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* Progress bar */}
          <div className="h-1.5 rounded-full bg-muted mb-5 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${completeness === 100 ? "bg-emerald-500" : completeness < 50 ? "bg-destructive" : "bg-amber-500"}`}
              style={{ width: `${completeness}%` }}
            />
          </div>

          <ul className="space-y-2.5">
            {REQUIRED_DOCS.map((r) => {
              const present = presentTypes.has(r.type);
              return (
                <li key={r.type} className="flex items-start gap-3">
                  {present ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
                  ) : (
                    <Clock className={`h-4 w-4 mt-0.5 shrink-0 ${r.urgent ? "text-destructive" : "text-amber-500"}`} />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium">{r.label}</span>
                      {r.urgent && !present && (
                        <Badge variant="destructive" className="text-[10px] py-0">urgent</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{r.description}</p>
                  </div>
                  {!present && (
                    <UploadShortcutClient docType={r.type} />
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      {/* Existing documents */}
      {documents.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No documents uploaded yet. Start by uploading your BIR 1901 and current COR.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">All documents</CardTitle>
            <CardDescription>{documents.length} file{documents.length === 1 ? "" : "s"} in vault</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {allTypes.map((type) => {
                const docs = byType.get(type)!;
                return (
                  <div key={type}>
                    <h3 className="text-xs font-semibold text-muted-foreground mb-2">
                      {TYPE_LABEL[type] ?? type}
                    </h3>
                    <ul className="space-y-2">
                      {docs.map((doc) => (
                        <li
                          key={doc.id}
                          className="flex items-center gap-3 border rounded-lg px-3 py-2.5"
                        >
                          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium truncate">{doc.filename}</div>
                            <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3 mt-0.5">
                              <span>Uploaded {dateLong(doc.createdAt)}</span>
                              {doc.issuedAt && <span>Issued {dateLong(doc.issuedAt)}</span>}
                              {doc.expiresAt && <span>Expires {dateLong(doc.expiresAt)}</span>}
                              {doc.notes && <span className="italic">{doc.notes}</span>}
                            </div>
                          </div>
                          <VaultDeleteButton id={doc.id} filename={doc.filename} />
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {profile && !profile.corCorrected && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          <p className="font-medium text-amber-700 dark:text-amber-400">COR correction pending</p>
          <p className="text-xs text-muted-foreground mt-1">
            Your COR shows the 8% election as &ldquo;No&rdquo; — a BIR encoding error. File Form 1905 at
            RDO 003, then upload the stamped acknowledgment and corrected COR here to clear this
            banner.
          </p>
        </div>
      )}
    </div>
  );
}

