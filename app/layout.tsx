import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Mailbox";

export const metadata: Metadata = {
  title: APP_NAME,
  description: "E-posta kutusu",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="tr" className={inter.className}>
      <body className="h-screen overflow-hidden bg-canvas text-ink">
        {children}
      </body>
    </html>
  );
}
