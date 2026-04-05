"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton({ label = "PDF出力" }: { label?: string }) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="gap-1.5 no-print"
      onClick={() => window.print()}
    >
      <Printer className="h-3.5 w-3.5" />
      {label}
    </Button>
  );
}
