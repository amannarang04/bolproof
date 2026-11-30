import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'BolProof – जो बोला, वो दर्ज हुआ',
  description: 'Voice-first wage agreement recorder for India\'s informal workers',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="hi">
      <body className="min-h-screen bg-ivory font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
