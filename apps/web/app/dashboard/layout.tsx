import type { Metadata } from "next";
import type * as React from "react";
import { RegisterServiceWorker } from "@/components/register-service-worker";

// icon/shortcut repeated on purpose: vinext replaces the root layout's whole `icons` key per segment.
export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "UserHQ", statusBarStyle: "default" },
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg", apple: "/icons/apple-touch-icon.png" },
};

export default function DashboardLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <>
      {children}
      <RegisterServiceWorker />
    </>
  );
}
