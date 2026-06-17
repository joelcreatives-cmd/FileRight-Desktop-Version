"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ElementType } from "react";

interface NavLinkProps {
  href: string;
  label: string;
  icon: ElementType;
}

export function NavLink({ href, label, icon: Icon }: NavLinkProps) {
  const pathname = usePathname();
  const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <Link
      href={href}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
        isActive
          ? "bg-accent text-accent-foreground font-medium"
          : "text-muted-foreground hover:text-foreground hover:bg-muted"
      }`}
    >
      <Icon
        className={`h-4 w-4 shrink-0 ${isActive ? "text-primary" : ""}`}
      />
      <span className="truncate">{label}</span>
    </Link>
  );
}
