import type { Metadata } from 'next';
import './globals.css';
import { body, display } from './fonts';

export const metadata: Metadata = {
  title: { default: 'Velo Admin', template: '%s · Velo Admin' },
  description: 'Internal operations console for Velo staff.',
  // Internal tool: keep it out of search engines.
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
