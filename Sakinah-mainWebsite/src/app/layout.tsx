import type { Metadata } from "next";
import { Cairo, El_Messiri } from "next/font/google";
import "./globals.css";

const body = Cairo({
  variable: "--font-body",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
});

const display = El_Messiri({
  variable: "--font-display",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: {
    default: "سكينة | SAKINAH للتطوير العقاري",
    template: "%s | سكينة",
  },
  description:
    "سكينة للتطوير العقاري — أسلوب حياة تستحقه. مشروعات سكنية تجمع بين الراحة والفخامة في القاهرة الجديدة.",
  metadataBase: new URL("https://sakinah.com.eg"),
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ar"
      dir="rtl"
      data-scroll-behavior="smooth"
      className={`${body.variable} ${display.variable} h-full antialiased`}
    >
      <body className="min-h-full font-body text-mist">{children}</body>
    </html>
  );
}
