"use client";

import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";

export function BackupButton() {
  function handleDownload() {
    window.location.href = "/api/backup";
  }

  return (
    <Button onClick={handleDownload} variant="outline" className="gap-2">
      <Download className="h-4 w-4" />
      Download backup (JSON)
    </Button>
  );
}
