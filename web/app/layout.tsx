import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Public_Sans, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const sans = Public_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const serif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-serif",
  axes: ["opsz"],
  display: "swap",
});
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Agentic BNPL Credit Risk",
  description: "Plateforme agentique de gestion du risque crédit BNPL : des agents IA notent, expliquent et recommandent, avec la source de chaque chiffre.",
};

export const viewport: Viewport = {
  themeColor: "#0b1016",
};

// Before first paint: the stored theme (dark by default) and the stored panel layout,
// so nothing flashes.
const BOOT = `(function(){try{
var d=document.documentElement;
d.dataset.theme=localStorage.getItem("theme")||"dark";
var r=localStorage.getItem("rail"),s=localStorage.getItem("sources"),w=localStorage.getItem("sourcesWidth");
if(r)d.dataset.rail=r;if(s)d.dataset.sources=s;if(w)d.style.setProperty("--src-user-w",w+"px");
}catch(e){}})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${sans.variable} ${serif.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      <body>
        <a className="skip-link" href="#contenu">
          Aller au contenu
        </a>
        {children}
      </body>
    </html>
  );
}
