import type * as React from "react";
import { PushPrompt } from "@/components/push-prompt";
import { RegisterServiceWorker } from "@/components/register-service-worker";

// Rendered as JSX, not `metadata`: dashboard pages use generateMetadata, so vinext
// streams metadata into a hidden <body> div, where browsers ignore rel="manifest".
// React 19 hoists these layout-shell tags into <head>.
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <>
      <link rel="manifest" href="/manifest.webmanifest" />
      <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content="UserHQ" />
      <meta name="theme-color" content="#0F182A" />
      {children}
      <RegisterServiceWorker />
      <PushPrompt />
    </>
  );
}
