import type { Metadata } from "next";
import AppShell from "@/components/AppShell";
import { DataProvider } from "@/components/DataProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI 可见度监测 · GEO Monitor",
  description: "监测品牌在国内主流 AI 大模型中的可见度",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <DataProvider>
          <AppShell>{children}</AppShell>
        </DataProvider>
      </body>
    </html>
  );
}
