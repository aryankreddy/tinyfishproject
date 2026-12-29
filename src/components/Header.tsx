'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useStore } from '@/components/store';

const PAGES = [
  { href: '/', name: 'Desk' },
  { href: '/appeals', name: 'Appeals' },
  { href: '/patterns', name: 'Patterns' },
  { href: '/rules', name: 'Rules' },
];

export default function Header() {
  const path = usePathname();
  const { mode, own, workspace: { madeUp }, switchTo } = useStore();

  return (
    <header className="on-bottle bg-bottle text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-1 px-4 pt-3 pb-2 sm:px-8">
        <Link href="/" className="wide text-lg font-extrabold tracking-tight">RxRecoup</Link>
        {madeUp && (path === '/appeals' || path === '/patterns') && <span className="narrow -ml-4 rounded-[3px] bg-white px-2 py-0.5 text-sm font-bold text-ink">Sample data</span>}
        <nav aria-label="Pages" className="order-last -mx-3 flex w-full sm:order-none sm:mx-0 sm:w-auto">
          {PAGES.map(({ href, name }) => (
            <Link
              key={href}
              href={href}
              aria-current={path === href ? 'page' : undefined}
              className="rounded-md px-3 py-2 text-[15px] font-medium text-bottle-soft hover:text-white aria-[current=page]:font-bold aria-[current=page]:text-white aria-[current=page]:underline aria-[current=page]:decoration-open aria-[current=page]:decoration-3 aria-[current=page]:underline-offset-8"
            >
              {name}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 text-sm">
          {own && (
            <button type="button" onClick={() => switchTo(mode === 'sample' ? 'own' : 'sample')} className="press rounded-md px-3 py-2 font-medium text-bottle-soft hover:text-white">
              {mode === 'sample' ? own.madeUp ? 'Back to practice claims' : 'Back to your claims' : 'See the sample'}
            </button>
          )}
          <Link href="/import" className="press rounded-md bg-bottle-line px-3 py-2 font-semibold hover:bg-lost">Add claims</Link>
        </div>
      </div>
    </header>
  );
}
