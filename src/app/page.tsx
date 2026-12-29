import Link from "next/link";

export default function Home() {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4">
      <div className="max-w-2xl w-full text-center">
        <h1 className="text-4xl font-bold text-gray-900 mb-3">RxRecoup</h1>
        <p className="text-lg text-gray-600 mb-2">
          Finds prescriptions a drug plan paid below cost, and writes the appeal
        </p>
        <p className="text-sm text-gray-500 mb-10">
          For independent pharmacies. Covers OptumRx, Humana, Express Scripts, CVS Caremark and Prime Therapeutics.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-10">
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
            href="/demo"
            className="order-first col-span-2 flex flex-col items-center gap-2 rounded-lg border border-blue-600 bg-blue-600 p-5 shadow-sm hover:bg-blue-700 transition-all"
          >
            <span className="text-2xl">&#9654;</span>
            <span className="text-sm font-medium text-white">Load Sample Data</span>
          </Link>
        </div>

        <p className="text-xs text-gray-500">
          A portfolio project. The sample claims, pharmacy and past appeals are made up, and nothing is sent to an insurer.
        </p>
      </div>
    </div>
  );
}
