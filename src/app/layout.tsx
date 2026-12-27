import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Zezinho",
    template: "%s · Zezinho",
  },
  description: "Controle simples do saldo de medicamentos e itens.",
  applicationName: "Zezinho",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Zezinho",
  },
};

export const viewport: Viewport = {
  themeColor: "#f6f8f4",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children, modal }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={geist.variable}>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body>{children}{modal}</body>
    </html>
  );
}
