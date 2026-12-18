import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const dmSans = localFont({
  src: [
    { path: './fonts/dm-sans-400.woff2', weight: '400', style: 'normal' },
    { path: './fonts/dm-sans-500.woff2', weight: '500', style: 'normal' },
    { path: './fonts/dm-sans-600.woff2', weight: '600', style: 'normal' },
    { path: './fonts/dm-sans-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-dm',
  display: 'swap',
});

const sora = localFont({
  src: [
    { path: './fonts/sora-600.woff2', weight: '600', style: 'normal' },
    { path: './fonts/sora-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-sora',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Viman',
  description: 'Visitor desk',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${dmSans.variable} ${sora.variable}`}>
      <body className={dmSans.className}>{children}</body>
    </html>
  );
}
