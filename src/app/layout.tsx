import type { Metadata, Viewport } from "next";
import "./globals.css";
import { launchGuard } from "./launch-guard";
import { ExperienceProvider } from "@/components/experience/provider";
import { StudioAppProvider } from "@/components/studio-app";
import { SessionProvider } from "@/components/session";
export const metadata: Metadata = {
  title: "Merveille Designs | Project workspace",
  description: "Merveille Designs architectural project and client portal",
  icons: { icon: "/favicon.png" },
  appleWebApp: { capable: true, title: "Merveille", statusBarStyle: "default" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#19191b",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        {/* The iOS installer can request this outside Safari's Access session. */}
        <link rel="apple-touch-icon" referrerPolicy="no-referrer" type="image/png" sizes="180x180"
          href={`${process.env.NEXT_PUBLIC_STUDIO_ICON_BASE || "/app"}/mark-180.png`} />
        <script dangerouslySetInnerHTML={{ __html: launchGuard }} />
        {/* Cloudflare Access requires the session cookie on the manifest request. */}
        <link rel="manifest" href="/studio.webmanifest" crossOrigin="use-credentials" />
        <link rel="preload" href="/fonts/InterVariable.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var p=JSON.parse(localStorage.getItem("merveille-appearance")||"null");var t=p&&p.theme;if(p&&["full","reduced","off"].includes(p.celebrations))document.documentElement.dataset.motion=p.celebrations;if(t==="light"||t==="dark"||t==="system")document.documentElement.dataset.theme=t==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t;}catch(e){}`,
          }}
        />
      </head>
      <body>
        <SessionProvider>
          <ExperienceProvider>
            <StudioAppProvider>{children}</StudioAppProvider>
          </ExperienceProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
