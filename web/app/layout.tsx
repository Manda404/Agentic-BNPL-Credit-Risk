import type { Metadata, Viewport } from "next";
import { Public_Sans, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const sans = Public_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const serif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-serif",
  axes: ["opsz"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Copilote crédit BNPL",
  description: "Questions sur les clients, les demandes, le risque et les campagnes, avec la source de chaque chiffre.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f7f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0f151d" },
  ],
};

// Before first paint: the stored theme (else the system's) and the stored panel layout,
// so nothing flashes. The system theme is followed live until the analyst picks one.
const BOOT = `(function(){try{
var d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)");
function t(){d.dataset.theme=localStorage.getItem("theme")||(m.matches?"dark":"light")}
t();m.addEventListener("change",t);
var r=localStorage.getItem("rail"),s=localStorage.getItem("sources"),w=localStorage.getItem("sourcesWidth");
if(r)d.dataset.rail=r;if(s)d.dataset.sources=s;if(w)d.style.setProperty("--src-user-w",w+"px");
}catch(e){}})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${sans.variable} ${serif.variable}`} suppressHydrationWarning>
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
