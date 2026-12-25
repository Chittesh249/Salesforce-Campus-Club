import type { Metadata } from "next";
import "lenis/dist/lenis.css";
import "./globals.css";
import SmoothScroll from "@/components/providers/SmoothScroll";


export const metadata: Metadata = {
  title: {
    default: "SALESFORCE CAMPUS CLUB",
    template: "%s | Salesforce Campus Club",
  },
  description:
    "Salesforce Campus Club is a student community exploring Salesforce, Agentforce, AI and technology — where ideas become experiences.",
  keywords: ["Salesforce Campus Club", "Salesforce", "Agentforce", "AI", "student community", "tech club"],
  icons: {
    icon: "/images/club logo.jpg",
    shortcut: "/images/club logo.jpg",
    apple: "/images/club logo.jpg",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <SmoothScroll>{children}</SmoothScroll>
      </body>
    </html>
  );
}
