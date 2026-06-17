"use client";

import { useState, useCallback, useRef } from "react";
import {
  Upload, FileText, ImageIcon, FileSpreadsheet,
  CheckCircle2, Loader2, ArrowLeft,
  FolderOpen, Wallet, FolderLock,
  Receipt,
} from "lucide-react";
import {
  Card, CardContent, CardHeader, CardTitle, CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { phpFormat } from "@/lib/format";
import { VAULT_DOC_TYPES } from "@/lib/vault-types";
import type { ParseResult, ParsedRecord, VaultItem } from "@/lib/imports/types";

// ─── helpers ──────────────────────────────────────────────────────────────────

const SUPPORTED_EXTENSIONS = new Set([
  "csv", "pdf", "jpg", "jpeg", "png", "webp", "heic", "heif", "zip",
]);

type Step = "drop" | "processing" | "review" | "done";

interface Progress { current: number; total: number; name: string }

async function getFilesFromEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    const file = await new Promise<File>((res, rej) => {
      (entry as FileSystemFileEntry).file(res, rej);
    });
    return [file];
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const allEntries: FileSystemEntry[] = [];
    let batch: FileSystemEntry[];
    do {
      batch = await new Promise<FileSystemEntry[]>((res, rej) => {
        reader.readEntries(res, rej);
      });
      allEntries.push(...batch);
    } while (batch.length > 0);
    const files: File[] = [];
    for (const child of allEntries) {
      if (child.name.startsWith(".") || child.name === "__MACOSX") continue;
      files.push(...(await getFilesFromEntry(child)));
    }
    return files;
  }
  return [];
}

function isSupportedFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return SUPPORTED_EXTENSIONS.has(ext) && !name.startsWith(".");
}

// ─── sub-components ───────────────────────────────────────────────────────────

function TypeBadge({ type }: { type: ParsedRecord["type"] }) {
  if (type === "income")
    return <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-emerald-100 text-emerald-700">income</Badge>;
  if (type === "expense")
    return <Badge variant="outline" className="text-[10px] px-1.5 py-0">expense</Badge>;
  return <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-muted-foreground">fee</Badge>;
}

function MatchCell({ record }: { record: ParsedRecord }) {
  if (record.type === "income") {
    const client = record.suggestedClientName;
    const inv = record.suggestedInvoiceSerial;
    const isExisting = Boolean(record.suggestedClientId);
    if (!client) return <span className="text-muted-foreground text-xs">—</span>;
    return (
      <span className="text-xs">
        <span className={isExisting ? "text-foreground" : "text-muted-foreground"}>
          {client}{isExisting ? " ✓" : " (new)"}
        </span>
        {inv && <span className="text-primary ml-1 font-medium">· #{inv}</span>}
      </span>
    );
  }
  if (record.suggestedCategory) {
    return <span className="text-xs text-muted-foreground">{record.suggestedCategory.replace(/_/g, " ").toLowerCase()}</span>;
  }
  return <span className="text-muted-foreground text-xs">—</span>;
}

// ─── page ─────────────────────────────────────────────────────────────────────

export default function UploadPage() {
  const [step, setStep] = useState<Step>("drop");
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);

  // Transaction records
  const [records, setRecords] = useState<ParsedRecord[]>([]);
  const [parseSource, setParseSource] = useState("");
  const [parseFilename, setParseFilename] = useState("");

  // Vault items — kept alongside original File objects for re-upload
  const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);
  const fileMapRef = useRef<Map<string, File>>(new Map()); // filename → File

  const [warnings, setWarnings] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [doneResult, setDoneResult] = useState<{
    payments: number; expenses: number; vaultSaved: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // ── processing ──────────────────────────────────────────────────────────────

  const processFiles = useCallback(async (files: File[]) => {
    const supported = files.filter((f) => isSupportedFile(f.name));
    if (supported.length === 0) {
      toast.error("No supported files found", {
        description: "Accepted: .csv, .pdf, .jpg, .png, .zip",
      });
      return;
    }

    setStep("processing");
    setRecords([]);
    setVaultItems([]);
    setWarnings([]);
    setDoneResult(null);
    fileMapRef.current = new Map();

    const allRecords: ParsedRecord[] = [];
    const allVaultItems: VaultItem[] = [];
    const allWarnings: string[] = [];
    let lastSource = "GENERIC_CSV";
    let lastFilename = supported[0].name;

    for (let i = 0; i < supported.length; i++) {
      const file = supported[i];
      setProgress({ current: i + 1, total: supported.length, name: file.name });

      // Keep file reference for vault uploads later
      fileMapRef.current.set(file.name, file);

      const formData = new FormData();
      formData.append("file", file);

      try {
        const res = await fetch("/api/upload/parse", { method: "POST", body: formData });
        if (!res.ok) {
          allWarnings.push(`Could not read "${file.name}": ${await res.text()}`);
          continue;
        }
        const result: ParseResult = await res.json();
        allRecords.push(...result.records);
        allVaultItems.push(...result.vaultItems);
        allWarnings.push(...result.warnings);
        lastSource = result.source;
        lastFilename = result.filename;
      } catch (err) {
        allWarnings.push(`Error reading "${file.name}": ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    setProgress(null);

    if (allWarnings.length > 0) {
      allWarnings.slice(0, 3).forEach((w) => toast.warning(w, { duration: 8000 }));
    }

    const hasAnything = allRecords.length > 0 || allVaultItems.length > 0;

    setRecords(allRecords);
    setVaultItems(allVaultItems);
    setWarnings(allWarnings);
    setParseSource(lastSource);
    setParseFilename(supported.length === 1 ? lastFilename : `${supported.length} files`);

    if (hasAnything) {
      setStep("review");
    } else {
      setStep("drop");
      toast.error("Nothing recognised", {
        description: "Try a Wise CSV, bank statement, service invoice photo, receipt photo, or BIR document scan.",
      });
    }
  }, []);

  // ── drop / file input ────────────────────────────────────────────────────────

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const items = Array.from(e.dataTransfer.items);
    const entries = items.map((i) => i.webkitGetAsEntry()).filter((e): e is FileSystemEntry => e !== null);
    const hasDirectory = entries.some((e) => e.isDirectory);
    if (hasDirectory || entries.length > 1) {
      const allFiles: File[] = [];
      for (const entry of entries) allFiles.push(...(await getFilesFromEntry(entry)));
      await processFiles(allFiles);
    } else {
      const file = e.dataTransfer.files[0];
      if (file) await processFiles([file]);
    }
  }, [processFiles]);

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) await processFiles(files);
    e.target.value = "";
  }, [processFiles]);

  const handleFolderChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) await processFiles(files);
    e.target.value = "";
  }, [processFiles]);

  // ── row toggles ──────────────────────────────────────────────────────────────

  const toggleRecord = (id: string) =>
    setRecords((prev) => prev.map((r) => r.id === id ? { ...r, include: !r.include } : r));
  const toggleAllRecords = (checked: boolean) =>
    setRecords((prev) => prev.map((r) => ({ ...r, include: checked })));
  const toggleVaultItem = (id: string) =>
    setVaultItems((prev) => prev.map((v) => v.id === id ? { ...v, include: !v.include } : v));
  const setVaultDocType = (id: string, type: string) =>
    setVaultItems((prev) => prev.map((v) => v.id === id ? { ...v, vaultDocType: type } : v));

  // ── save all ─────────────────────────────────────────────────────────────────

  const handleSaveAll = async () => {
    const selectedRecords = records.filter((r) => r.include && r.type !== "fee");
    const selectedVault = vaultItems.filter((v) => v.include);

    if (selectedRecords.length === 0 && selectedVault.length === 0) {
      toast.error("Nothing selected to save.");
      return;
    }

    // Vault items without a type selected
    const unclassified = selectedVault.filter((v) => !v.vaultDocType);
    if (unclassified.length > 0) {
      toast.error(`Select a document type for: ${unclassified.map((v) => v.filename).join(", ")}`);
      return;
    }

    setIsSaving(true);
    let paymentsCreated = 0;
    let expensesCreated = 0;
    let vaultSaved = 0;
    const allWarnings: string[] = [];

    try {
      // 1. Commit transaction records
      if (selectedRecords.length > 0) {
        const res = await fetch("/api/upload/commit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: parseSource, filename: parseFilename, records: records.filter((r) => r.include) }),
        });
        if (!res.ok) throw new Error(await res.text());
        const result = await res.json();
        paymentsCreated = result.paymentsCreated;
        expensesCreated = result.expensesCreated;
        if (result.warnings?.length) allWarnings.push(...result.warnings);
      }

      // 2. Upload vault items (re-submit original files)
      for (const item of selectedVault) {
        const file = fileMapRef.current.get(item.filename);
        if (!file) {
          allWarnings.push(`Could not find file "${item.filename}" for vault upload.`);
          continue;
        }
        const fd = new FormData();
        fd.append("file", file);
        fd.append("type", item.vaultDocType!);
        if (item.invoiceSerial) fd.append("invoiceSerial", item.invoiceSerial);
        const res = await fetch("/api/vault/upload", { method: "POST", body: fd });
        if (res.ok) {
          vaultSaved++;
        } else {
          const data = await res.json().catch(() => ({}));
          if (res.status === 409) {
            allWarnings.push(`"${item.filename}" is already in the vault — skipped.`);
          } else {
            allWarnings.push(`Vault upload failed for "${item.filename}": ${data.error ?? "Unknown error"}`);
          }
        }
      }

      allWarnings.forEach((w) => toast.warning(w, { duration: 8000 }));
      setDoneResult({ payments: paymentsCreated, expenses: expensesCreated, vaultSaved });
      setStep("done");
      toast.success("All saved.");
    } catch (err) {
      toast.error("Save failed", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSaving(false);
    }
  };

  // ── derived ───────────────────────────────────────────────────────────────────

  const selectedRecords = records.filter((r) => r.include);
  const allRecordsSelected = records.length > 0 && records.every((r) => r.include);
  const totalIncome = selectedRecords.filter((r) => r.type === "income").reduce((s, r) => s + r.grossPHP, 0);
  const totalExpenses = selectedRecords.filter((r) => r.type === "expense").reduce((s, r) => s + r.grossPHP, 0);
  const selectedVault = vaultItems.filter((v) => v.include);
  const totalSaving = selectedRecords.length + selectedVault.length;

  const resetToStart = () => {
    setStep("drop");
    setRecords([]);
    setVaultItems([]);
    setWarnings([]);
    setDoneResult(null);
    setProgress(null);
    fileMapRef.current = new Map();
  };

  // ── render ────────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Import Documents</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Drop anything — service invoice photos, bank CSVs, BIR documents, receipts, or a ZIP of all of them.
          The app figures out what each file is and saves it in the right place.
        </p>
      </div>

      {/* ── Drop zone ──────────────────────────────────────────────────────── */}
      {step === "drop" && (
        <>
        {/* What this handles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { Icon: Receipt, label: "Service Invoice photo", sub: "Auto-logged as income · saved to Vault" },
            { Icon: FileSpreadsheet, label: "Wise / Bank CSV", sub: "BDO · BPI · Maya · GCash" },
            { Icon: ImageIcon, label: "Expense receipt photo", sub: "OCR → expense entry" },
            { Icon: FolderLock, label: "BIR documents", sub: "COR · ATP · 1905 · BOA stamp → Vault" },
          ].map(({ Icon, label, sub }) => (
            <div key={label} className="flex items-center gap-3 rounded-xl border border-dashed p-3 text-muted-foreground">
              <Icon className="h-4 w-4 shrink-0" />
              <div>
                <div className="text-[11px] font-semibold text-foreground">{label}</div>
                <div className="text-[10px] mt-0.5">{sub}</div>
              </div>
            </div>
          ))}
        </div>
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center gap-5 rounded-2xl border-2 border-dashed p-16 transition-colors select-none ${
            isDragging ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-muted-foreground/40 hover:bg-muted/10"
          }`}
        >
          <Upload className="h-8 w-8 text-muted-foreground" />
          <div className="text-center">
            <p className="font-medium">Drop any file, ZIP, or folder here</p>
            <p className="text-sm text-muted-foreground mt-1">or choose what to open:</p>
          </div>
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>Browse files</Button>
            <Button variant="outline" size="sm" onClick={() => folderInputRef.current?.click()}>
              <FolderOpen className="h-3.5 w-3.5 mr-1.5" />
              Choose folder
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">.csv · .pdf · .jpg · .png · .zip · folders</p>
          <input ref={fileInputRef} type="file" className="hidden"
            accept=".csv,.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.zip" multiple onChange={handleFileChange} />
          <input ref={folderInputRef} type="file" className="hidden"
            // @ts-expect-error — non-standard but widely supported
            webkitdirectory="" multiple onChange={handleFolderChange} />
        </div>
        </>
      )}

      {/* ── Processing ─────────────────────────────────────────────────────── */}
      {step === "processing" && (
        <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed p-16 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin" />
          <div className="text-center">
            <p className="font-medium text-foreground">
              {progress ? `Reading file ${progress.current} of ${progress.total}…` : "Reading your document…"}
            </p>
            {progress && <p className="text-sm mt-1 truncate max-w-xs">{progress.name}</p>}
            {!progress && <p className="text-sm mt-1">Extracting data · matching to your records</p>}
          </div>
        </div>
      )}

      {/* ── Done ───────────────────────────────────────────────────────────── */}
      {step === "done" && doneResult && (
        <div className="flex flex-col items-center justify-center gap-6 rounded-2xl border-2 border-dashed p-16">
          <CheckCircle2 className="h-10 w-10 text-green-500" />
          <div className="text-center space-y-1">
            <p className="font-semibold text-lg">All saved</p>
            {doneResult.payments > 0 && (
              <p className="text-sm text-muted-foreground flex items-center justify-center gap-1.5">
                <Wallet className="h-3.5 w-3.5" />
                {doneResult.payments} income payment{doneResult.payments !== 1 ? "s" : ""} logged
              </p>
            )}
            {doneResult.expenses > 0 && (
              <p className="text-sm text-muted-foreground flex items-center justify-center gap-1.5">
                <FileText className="h-3.5 w-3.5" />
                {doneResult.expenses} expense{doneResult.expenses !== 1 ? "s" : ""} recorded
              </p>
            )}
            {doneResult.vaultSaved > 0 && (
              <p className="text-sm text-muted-foreground flex items-center justify-center gap-1.5">
                <FolderLock className="h-3.5 w-3.5" />
                {doneResult.vaultSaved} document{doneResult.vaultSaved !== 1 ? "s" : ""} saved to Vault
              </p>
            )}
          </div>
          <Button variant="outline" onClick={resetToStart}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Upload more
          </Button>
        </div>
      )}

      {/* ── Review ─────────────────────────────────────────────────────────── */}
      {step === "review" && (
        <div className="space-y-6">
          {/* Transaction records */}
          {records.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <CardTitle className="text-base">Transactions detected</CardTitle>
                    <CardDescription>
                      {records.length} row{records.length !== 1 ? "s" : ""} ·{" "}
                      {records.filter((r) => r.type === "income").length} income ·{" "}
                      {records.filter((r) => r.type === "expense").length} expense
                    </CardDescription>
                  </div>
                  <Badge variant="outline">{parseSource.replace(/_/g, " ")}</Badge>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-y bg-muted/30">
                        <th className="px-4 py-2 w-10">
                          <input type="checkbox" checked={allRecordsSelected}
                            onChange={(e) => toggleAllRecords(e.target.checked)}
                            className="rounded" aria-label="Select all" />
                        </th>
                        <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Date</th>
                        <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Description</th>
                        <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Type</th>
                        <th className="px-4 py-2 text-right text-xs font-semibold text-muted-foreground">Amount (PHP)</th>
                        <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Match</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {records.map((record) => (
                        <tr key={record.id} className={`transition-opacity ${record.include ? "" : "opacity-35"}`}>
                          <td className="px-4 py-3">
                            <input type="checkbox" checked={record.include}
                              onChange={() => toggleRecord(record.id)} className="rounded" />
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums whitespace-nowrap">{record.date}</td>
                          <td className="px-4 py-3 max-w-xs">
                            <div className="truncate font-medium text-sm">{record.description}</div>
                            {record.grossForeign != null && record.foreignCurrency && (
                              <div className="text-xs text-muted-foreground mt-0.5">
                                {record.foreignCurrency}{" "}
                                {record.grossForeign.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                                {record.fxRate && ` @ ${record.fxRate}`}
                              </div>
                            )}
                            {record.needsFxRate && (
                              <div className="text-xs text-amber-600 mt-0.5">⚠ FX rate unknown — verify PHP amount</div>
                            )}
                          </td>
                          <td className="px-4 py-3"><TypeBadge type={record.type} /></td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-sm">
                            {record.grossPHP > 0 ? phpFormat(record.grossPHP) : "—"}
                          </td>
                          <td className="px-4 py-3"><MatchCell record={record} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Vault items */}
          {vaultItems.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Documents to Vault</CardTitle>
                <CardDescription>
                  These files will be saved to your audit-defense document store.
                  Select a type for any unclassified documents.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {vaultItems.map((item) => (
                    <li key={item.id} className={`flex items-center gap-3 py-3 transition-opacity ${item.include ? "" : "opacity-35"}`}>
                      <input type="checkbox" checked={item.include}
                        onChange={() => toggleVaultItem(item.id)} className="rounded shrink-0" />
                      <FolderLock className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{item.filename}</div>
                        {item.label !== item.filename && (
                          <div className="text-xs text-muted-foreground mt-0.5">{item.label}</div>
                        )}
                      </div>
                      <div className="shrink-0 w-64">
                        {item.vaultDocType ? (
                          <Badge variant="outline" className="text-xs">
                            {VAULT_DOC_TYPES.find(([v]) => v === item.vaultDocType)?.[1]?.split("—")[0]?.trim() ?? item.vaultDocType}
                          </Badge>
                        ) : (
                          <Select value={item.vaultDocType ?? ""} onValueChange={(v) => setVaultDocType(item.id, v as string)}>
                            <SelectTrigger className="h-7 text-xs">
                              <SelectValue placeholder="What is this?" />
                            </SelectTrigger>
                            <SelectContent>
                              {VAULT_DOC_TYPES.map(([val, label]) => (
                                <SelectItem key={val} value={val} className="text-xs">{label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {/* Warnings */}
          {warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/20 px-4 py-3 space-y-1">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1">Parser notes</p>
              {warnings.map((w, i) => <p key={i} className="text-xs text-amber-700 dark:text-amber-400">{w}</p>)}
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-between">
            <div className="text-sm text-muted-foreground flex gap-4">
              {totalIncome > 0 && (
                <span>Income: <span className="font-mono text-foreground font-medium">{phpFormat(totalIncome)}</span></span>
              )}
              {totalExpenses > 0 && (
                <span>Expenses: <span className="font-mono text-foreground font-medium">{phpFormat(totalExpenses)}</span></span>
              )}
              {selectedVault.length > 0 && (
                <span>{selectedVault.length} vault doc{selectedVault.length !== 1 ? "s" : ""}</span>
              )}
              {totalSaving === 0 && <span className="italic">Nothing selected</span>}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={resetToStart}>Cancel</Button>
              <Button size="sm" onClick={handleSaveAll} disabled={totalSaving === 0 || isSaving}>
                {isSaving ? (
                  <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Saving…</>
                ) : (
                  `Save all (${totalSaving})`
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
