import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { parsePrefs, PREFS_COOKIE, prefsAttributes, TOUR_COOKIE } from "../lib/prefs";
import { Nav } from "./nav";
import { Settings } from "./settings";
import { Tour } from "./tour";
import "./globals.css";

export const metadata: Metadata = { title: "EXPIM — управленческая аналитика" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Preferences live in cookies, so the page is rendered in the right theme at once.
  const store = await cookies();
  const prefs = parsePrefs(store.get(PREFS_COOKIE)?.value);
  return (
    <html lang="ru" {...prefsAttributes(prefs)}>
      <body>
        <header>
          <div className="header-inner">
            <strong className="brand">EXPIM</strong>
            <Suspense>
              <Nav />
            </Suspense>
            <div className="header-tools">
              <Tour autoStart={!store.has(TOUR_COOKIE)} />
              <Settings initial={prefs} />
            </div>
          </div>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
