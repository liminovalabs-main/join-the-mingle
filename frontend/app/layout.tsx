import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/layout/providers";
import { SiteChrome } from "@/components/layout/site-chrome";

export const metadata: Metadata = {
  title: "Mingler — Curated Social Experiences in London",
  description:
    "Discover London's most engaging curated dining, cocktails, and cultural experiences. Connect naturally with discerning people at exceptional venues.",
  keywords: [
    "London social events",
    "Curated dining London",
    "London cocktail mixers",
    "Meet people London",
    "Mingler London",
  ],
  authors: [{ name: "Mingler London" }],
  openGraph: {
    title: "Mingler — Curated Social Experiences in London",
    description:
      "London's curated platform for intimate group dining, tastings, and connection.",
    url: "https://mingler.co.uk",
    siteName: "Mingler",
    locale: "en_GB",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en-GB"
      suppressHydrationWarning
      className="h-full antialiased"
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800;900&family=Inter:wght@300;400;500;600;700&display=swap"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var isExtAttr = function(attr) {
                    return attr && (attr.indexOf('bis_') === 0 || attr.indexOf('__processed_') === 0);
                  };
                  var observer = new MutationObserver(function(mutations) {
                    for (var i = 0; i < mutations.length; i++) {
                      var m = mutations[i];
                      if (m.type === 'attributes') {
                        var name = m.attributeName;
                        if (isExtAttr(name) && m.target.hasAttribute && m.target.hasAttribute(name)) {
                          m.target.removeAttribute(name);
                        }
                      }
                    }
                  });
                  observer.observe(document.documentElement, {
                    attributes: true,
                    subtree: true
                  });
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-brand-ivory text-brand-ink selection:bg-brand-coral selection:text-white"
      >
        <Providers>
          <SiteChrome>{children}</SiteChrome>
        </Providers>
      </body>
    </html>
  );
}
