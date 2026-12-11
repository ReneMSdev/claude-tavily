import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tavily Search",
  description: "Web search powered by Tavily",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
