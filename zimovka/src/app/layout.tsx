import type { Metadata, Viewport } from "next";
import "@fontsource-variable/lora";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: "Зимовка животных — 3D-презентация",
  description: "Пять стратегий выживания зимой. Научно-популярная 3D-презентация, биология, 8 класс.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#c9d2dc" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
