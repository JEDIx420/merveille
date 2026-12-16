import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ExperienceProvider } from "@/components/experience/provider";
import { SessionProvider } from "@/components/session";
export const metadata: Metadata = {
  title: "Merveille Designs | Project workspace",
  description: "Merveille Designs architectural project and client portal",
  icons: { icon: "/favicon.png" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#191919",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/InterVariable.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var p=JSON.parse(localStorage.getItem("merveille-appearance")||"null");var t=p&&p.theme;if(p&&["full","reduced","off"].includes(p.celebrations))document.documentElement.dataset.motion=p.celebrations;if(t==="light"||t==="dark"||t==="system")document.documentElement.dataset.theme=t==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t;}catch(e){}`,
          }}
        />
      </head>
      <body>
        <SessionProvider>
          <ExperienceProvider>{children}</ExperienceProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
