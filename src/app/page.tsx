import Link from "next/link";

export default function Home() {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4">
      <div className="max-w-2xl w-full text-center">
        <h1 className="text-4xl font-bold text-gray-900 mb-3">RxRecoup</h1>
        <p className="text-lg text-gray-600 mb-2">
          Automated MAC Appeal Recovery for Independent Pharmacies
        </p>
        <p className="text-sm text-gray-500 mb-10">
          Identify underpaid claims · Generate appeal documents · Recover lost revenue
        </p>

        <div className="grid grid-cols-3 gap-4 mb-12">
          <Link
            href="/upload"
            className="flex flex-col items-center gap-2 rounded-lg border border-gray-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all"
          >
            <span className="text-2xl">&#128194;</span>
            <span className="text-sm font-medium text-gray-700">Upload Claims</span>
          </Link>
          <Link
            href="/dashboard"
            className="flex flex-col items-center gap-2 rounded-lg border border-gray-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all"
          >
            <span className="text-2xl">&#128202;</span>
            <span className="text-sm font-medium text-gray-700">Dashboard</span>
          </Link>
          <Link
            href="/appeals"
            className="flex flex-col items-center gap-2 rounded-lg border border-gray-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all"
          >
            <span className="text-2xl">&#128196;</span>
            <span className="text-sm font-medium text-gray-700">Appeals</span>
          </Link>
          <Link
            href="/recovery"
            className="flex flex-col items-center gap-2 rounded-lg border border-gray-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all"
          >
            <span className="text-2xl">&#128176;</span>
            <span className="text-sm font-medium text-gray-700">Recovery</span>
          </Link>
          <Link
            href="/portal-demo"
            className="flex flex-col items-center gap-2 rounded-lg border border-gray-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all"
          >
            <span className="text-2xl">&#129302;</span>
            <span className="text-sm font-medium text-gray-700">Portal Demo</span>
          </Link>
          <Link
            href="/demo"
            className="flex flex-col items-center gap-2 rounded-lg border border-blue-600 bg-blue-600 p-5 shadow-sm hover:bg-blue-700 transition-all"
          >
            <span className="text-2xl">&#9654;</span>
            <span className="text-sm font-medium text-white">Launch Demo</span>
          </Link>
        </div>

        <div className="grid grid-cols-3 gap-6 text-center">
          <div>
            <p className="text-2xl font-bold text-gray-900">$3.2B</p>
            <p className="text-xs text-gray-500 mt-1">Annual underpayments to pharmacies</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-gray-900">&lt;15%</p>
            <p className="text-xs text-gray-500 mt-1">Of eligible appeals ever filed</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-gray-900">30 sec</p>
            <p className="text-xs text-gray-500 mt-1">To generate vs 30 min manually</p>
          </div>
        </div>
      </div>
    </div>
  );
}
