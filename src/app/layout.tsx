import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/archivo/wdth.css';
import './globals.css';
import { StoreProvider } from '@/components/store';

export const metadata: Metadata = {
  title: 'RxRecoup',
  description: 'Finds prescriptions a drug plan paid below cost, shows how long is left to object, and writes the appeal. A portfolio project on sample data.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <StoreProvider>{children}</StoreProvider>
      </body>
    </html>
  );
}
