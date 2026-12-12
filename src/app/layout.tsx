import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { RegisterServiceWorker } from "@/components/site/register-sw";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: { default: "TIVIO.ie · Discover and book unforgettable events", template: "%s · TIVIO.ie" },
  description: "Live music, parties, food, culture and more across Ireland and the UK. Book in seconds, tickets on your phone.",
  applicationName: "TIVIO.ie",
  appleWebApp: { capable: true, title: "TIVIO.ie", statusBarStyle: "black-translucent" },
  icons: { icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
  openGraph: { type: "website", siteName: "TIVIO.ie" },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IE" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* The mobile splash shows once per browser session: later loads skip it before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: "try{var d=document.documentElement;if(sessionStorage.getItem('tv_splash'))d.classList.add('splash-seen');else{sessionStorage.setItem('tv_splash','1');setTimeout(function(){d.classList.add('splash-seen')},2000)}}catch(e){}" }} />
      </head>
      <body className="min-h-full">
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
