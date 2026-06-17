"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Upload } from "lucide-react";
import { VaultUploadDialog } from "./upload-dialog";

export function UploadShortcutClient({ docType }: { docType: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="shrink-0 h-7 px-2 text-xs gap-1"
        onClick={() => setOpen(true)}
      >
        <Upload className="h-3 w-3" />
        Upload
      </Button>
      <VaultUploadDialog open={open} onOpenChange={setOpen} defaultType={docType} />
    </>
  );
}
