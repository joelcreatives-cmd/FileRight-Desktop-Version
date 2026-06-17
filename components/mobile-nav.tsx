"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Menu, ShieldCheck, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { SidebarNav, type SidebarBadges } from "@/components/sidebar-nav";

/**
 * Mobile navigation drawer. The desktop sidebar is `hidden md:flex`, so on phones
 * and small tablets there is otherwise no way to reach the other sections. This
 * renders a hamburger (shown only below `md`) that opens the same SidebarNav in a
 * left-anchored sheet. The drawer auto-closes on route change so tapping a link
 * navigates and dismisses in one gesture.
 */
export function MobileNav({
  badges,
  regimeLabel,
  rdoLabel,
  displayName,
  tin,
  initials,
}: {
  badges?: SidebarBadges;
  regimeLabel: string;
  rdoLabel: string;
  displayName: string;
  tin: string;
  initials: string;
}) {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
  const [lastPath, setLastPath] = React.useState(pathname);

  // Close the drawer when the route changes (user tapped a nav link). Adjusting
  // state during render on a changed value is React's recommended pattern — no effect.
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger
        aria-label="Open navigation menu"
        className="md:hidden flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Menu className="h-5 w-5" />
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/30 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 md:hidden" />
        <DialogPrimitive.Popup className="fixed inset-y-0 left-0 z-50 flex w-[17rem] max-w-[85vw] flex-col bg-sidebar shadow-xl outline-none duration-150 data-open:animate-in data-open:slide-in-from-left data-closed:animate-out data-closed:slide-out-to-left md:hidden">
          <DialogPrimitive.Title className="sr-only">Navigation menu</DialogPrimitive.Title>
          <div className="flex h-16 items-center gap-3 border-b px-5 shrink-0">
            <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center shrink-0 shadow-sm">
              <ShieldCheck className="h-4 w-4 text-primary-foreground" />
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <span className="font-bold text-sm tracking-tight text-foreground leading-tight">
                FileRight
              </span>
              <span className="text-[10px] text-muted-foreground tracking-wide truncate">
                {regimeLabel}
                {rdoLabel ? ` · ${rdoLabel}` : ""}
              </span>
            </div>
            <DialogPrimitive.Close
              aria-label="Close navigation menu"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>

          <SidebarNav badges={badges} />

          <div className="border-t p-4 shrink-0">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">{displayName}</div>
                <div className="font-mono text-[10px] text-muted-foreground">{tin}</div>
              </div>
            </div>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
