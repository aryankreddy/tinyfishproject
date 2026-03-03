import CSVUploader from '@/components/CSVUploader';
import Link from 'next/link';

export default function UploadPage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" className="text-lg font-bold text-gray-900">
            RxRecoup
          </Link>
          <nav className="flex items-center gap-6 text-sm">
            <Link href="/upload" className="font-medium text-blue-600">Upload</Link>
            <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">Dashboard</Link>
            <Link href="/appeals" className="text-gray-500 hover:text-gray-700">Appeals</Link>
            <Link href="/portal-demo" className="text-gray-500 hover:text-gray-700">Portal Demo</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-10">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-900">Upload Claims</h1>
          <p className="mt-1 text-sm text-gray-500">
            Import your pharmacy claims CSV to identify underwater reimbursements and generate appeals.
          </p>
        </div>
        <CSVUploader />
      </main>
    </div>
  );
}
