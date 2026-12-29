'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useStore } from '@/components/store';

const PAGES = [
  { href: '/', name: 'Claims' },
  { href: '/appeals', name: 'Appeals' },
];

export default function Header() {
  const path = usePathname();
  const { mode, own, workspace: { madeUp }, switchTo } = useStore();

  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 px-4 py-2 sm:gap-x-6 sm:px-8">
        <Link href="/" className="text-lg font-semibold tracking-tight">RxRecoup</Link>
        <Link href="/import" className="py-3 text-soft hover:text-ink max-sm:ml-auto sm:order-last">Add claims</Link>
        <div className="w-full sm:hidden" />
        <nav aria-label="Pages" className="-ml-2 flex sm:ml-0">
          {PAGES.map(({ href, name }) => (
            <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} className="px-2 py-3 text-soft hover:text-ink aria-[current=page]:text-ink sm:px-3">{name}</Link>
          ))}
        </nav>
        <div className="ml-auto flex gap-x-4 text-soft sm:gap-x-6">
          {madeUp && <span className="py-3">{mode === 'sample' ? 'Sample data' : 'Practice data'}</span>}
          {own && <button type="button" onClick={() => switchTo(mode === 'sample' ? 'own' : 'sample')} className="link">{mode === 'own' ? 'See sample' : own.madeUp ? 'See practice' : 'See yours'}</button>}
        </div>
      </div>
    </header>
  );
}
