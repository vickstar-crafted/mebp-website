import { jsonLd } from "@/lib/json-ld";
import { CustomerProvider } from "@/context/CustomerContext";
import { CartProvider } from "@/context/CartContext";
import SiteFooter from "@/components/SiteFooter";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.mebpbooks.com"),

  title: {
    default:
      "Model Educational Book Publishers | Quality Educational Books in Nigeria",
    template: "%s | MEBP",
  },

  description:
    "Model Educational Book Publishers Limited provides quality, accessible and affordable educational books for nursery and primary school learners in Nigeria.",

  keywords: [
    "MEBP",
    "Model Educational Book Publishers",
    "Educational Books Nigeria",
    "Educational Publishers Nigeria",
    "Primary School Books Nigeria",
    "Nursery School Books Nigeria",
    "Primary School Textbooks",
    "Mathematics Books for Primary Schools",
    "English Books for Primary Schools",
    "Handwriting Books for Children",
    "Verbal Reasoning Books",
    "Quantitative Reasoning Books",
    "Educational Storybooks",
    "Learning Materials for Children",
  ],

  authors: [
    {
      name: "Model Educational Book Publishers Limited",
    },
  ],

  creator: "Model Educational Book Publishers Limited",

  publisher: "Model Educational Book Publishers Limited",

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },

  openGraph: {
    type: "website",
    locale: "en_NG",
    url: "https://www.mebpbooks.com",
    siteName: "Model Educational Book Publishers",
    title:
      "Model Educational Book Publishers | Quality Educational Books in Nigeria",
    description:
      "Discover quality and affordable educational books for nursery and primary school learners in Nigeria.",
  },

  twitter: {
    card: "summary_large_image",
    title:
      "Model Educational Book Publishers | Quality Educational Books in Nigeria",
    description:
      "Discover quality and affordable educational books for nursery and primary school learners in Nigeria.",
  },
};

const themeScript = `(function(){try{if(localStorage.getItem("mebp-theme")==="dark"){document.documentElement.classList.add("dark");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Model Educational Book Publishers Limited",
    alternateName: "MEBP",
    url: "https://www.mebpbooks.com",
    logo: "https://www.mebpbooks.com/icon.png",
    description:
      "Model Educational Book Publishers Limited provides quality, accessible and affordable educational books for nursery and primary school learners in Nigeria.",
  };

  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Model Educational Book Publishers",
    alternateName: "MEBP",
    url: "https://www.mebpbooks.com",
    description:
      "Quality educational books for nursery and primary school learners in Nigeria.",
    publisher: {
      "@type": "Organization",
      name: "Model Educational Book Publishers Limited",
    },
  };

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Applies the saved light/dark choice before the page paints. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        {/* Organization structured data */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLd(organizationSchema),
          }}
        />

        {/* Website structured data */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLd(websiteSchema),
          }}
        />

        <CartProvider>
          <CustomerProvider>
            <main className="flex-1">
              {children}
            </main>

            <SiteFooter />
          </CustomerProvider>
        </CartProvider>
      </body>
    </html>
  );
}