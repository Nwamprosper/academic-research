import type { Metadata, Viewport } from "next";
import { DM_Sans, Fraunces, Source_Serif_4 } from "next/font/google";
import { IntroSplash, introHeadScript } from "@/components/intro-splash";
import { ThemeSync } from "@/components/theme-toggle";
import { APP_DESCRIPTION, APP_NAME } from "@/lib/copy";
import { displayScript } from "@/lib/display";
import "./globals.css";

// The typeface follows the text size (globals.css); only the default size's font is preloaded.
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", display: "swap" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap", axes: ["opsz"] });
const sourceSerif = Source_Serif_4({ subsets: ["latin"], variable: "--font-source-serif", display: "swap", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "https://libresci.com"),
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: APP_DESCRIPTION,
  applicationName: APP_NAME,
  openGraph: { siteName: APP_NAME, type: "website", locale: "en_GB" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f8fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1b2b" },
  ],
};

/** Runs before first paint: stored choice wins, otherwise follow the OS. */
const themeScript = `(function(){try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      data-theme="light"
      data-size="md"
      className={`${dmSans.variable} ${fraunces.variable} ${sourceSerif.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript + ";" + displayScript + ";" + introHeadScript }} />
      </head>
      <body className="min-h-dvh">
        <IntroSplash />
        <ThemeSync />
        {children}
      </body>
    </html>
  );
}
