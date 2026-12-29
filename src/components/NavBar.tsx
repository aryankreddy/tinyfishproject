'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavLink {
  href: string;
  label: string;
  highlight?: boolean;
}

const NAV_LINKS: NavLink[] = [
  { href: '/upload', label: 'Upload' },
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/appeals', label: 'Appeals' },
  { href: '/recovery', label: 'Recovery' },
  { href: '/demo', label: 'Demo', highlight: true },
];

export default function NavBar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-gray-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-y-2 px-4 py-3 sm:px-6 sm:py-4">
        <Link href="/" className="text-lg font-bold text-gray-900 hover:text-blue-700 transition-colors">
          RxRecoup
        </Link>
        <nav className="-mx-2 flex items-center text-sm sm:mx-0 sm:gap-1">
          {NAV_LINKS.map(({ href, label, highlight }) => {
            const isActive = pathname === href;
            if (highlight) {
              return (
                <Link
                  key={href}
                  href={href}
                  className={`ml-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-700 text-white'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {label}
                </Link>
              );
            }
            return (
              <Link
                key={href}
                href={href}
                className={`rounded-md px-2 py-1.5 transition-colors sm:px-3 ${
                  isActive
                    ? 'font-medium text-blue-600 bg-blue-50'
                    : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
