'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useStore } from '@/components/store';

const PAGES = [
  { href: '/', name: 'Claims' },
  { href: '/appeals', name: 'Appeals' },
  { href: '/rules', name: 'Deadlines' },
];

export default function Header() {
  const path = usePathname();
  const { mode, own, workspace: { madeUp }, switchTo } = useStore();

  return (
    <header className="page flex flex-wrap items-center gap-x-4 pt-2 sm:gap-x-8 sm:pt-3">
      <Link href="/" className="py-2 font-semibold tracking-tight">RxRecoup</Link>
      <Link href="/import" aria-current={path === '/import' ? 'page' : undefined} className="py-2 text-soft hover:text-ink aria-[current=page]:text-ink max-sm:ml-auto sm:order-last">Add claims</Link>
      <div className="w-full sm:hidden" />
      <nav aria-label="Pages" className="flex gap-x-5">
        {PAGES.map(({ href, name }) => (
          <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} className="py-2 text-soft hover:text-ink aria-[current=page]:text-ink">{name}</Link>
        ))}
      </nav>
      <div className="ml-auto flex gap-x-4 text-soft">
        {madeUp && <span className={own ? 'max-sm:hidden' : ''}>{mode === 'sample' ? 'Sample data' : 'Practice data'}</span>}
        {own && <button type="button" onClick={() => switchTo(mode === 'sample' ? 'own' : 'sample')} className="link">{mode === 'own' ? 'See sample' : own.madeUp ? 'See practice' : 'See yours'}</button>}
      </div>
    </header>
  );
}
