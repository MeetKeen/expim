"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const items = [
  { href: "/", label: "Обзор" },
  { href: "/operations", label: "Операции" },
  { href: "/stock", label: "Остатки" },
];

export function Nav() {
  const pathname = usePathname();
  const params = useSearchParams();
  // The selected period follows the user between screens.
  const period = new URLSearchParams(
    ["from", "to"].flatMap((key) => (params.get(key) ? [[key, params.get(key)!]] : [])),
  ).toString();
  return (
    <nav>
      {items.map((i) => (
        <Link key={i.href} href={period ? `${i.href}?${period}` : i.href} aria-current={pathname === i.href ? "page" : undefined}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
