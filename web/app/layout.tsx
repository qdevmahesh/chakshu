import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Chakshu • Guardian Eye for AI Agents',
  description: 'Local-first AI agent observability, telemetry, and security audit dashboard',
  robots: {
    index: false,
    follow: false,
  },
  icons: {
    icon: '/icon.svg',
    shortcut: '/icon.svg',
    apple: '/icon.svg',
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('chakshu-theme');if(t!=='dark'&&t!=='light'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
