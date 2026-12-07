import type { Metadata, Viewport } from "next";
import "./globals.css";
import { DialogProvider } from "../components/DialogProvider";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#059669",
};

export const metadata: Metadata = {
  title: "Possify - Aplikasi Kasir Modern & Mudah di-Hosting",
  description: "Aplikasi Point of Sale (POS) modern, cepat, responsif, dan siap di-hosting langsung di Vercel.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Possify",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <body className="min-h-[100dvh] bg-slate-50 text-slate-900 antialiased">
        <DialogProvider>{children}</DialogProvider>
      </body>
    </html>
  );
}
