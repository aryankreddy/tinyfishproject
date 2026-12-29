import CSVUploader from '@/components/CSVUploader';

export default function UploadPage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <main className="mx-auto max-w-3xl px-4 sm:px-6 py-10">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-900">Upload Claims</h1>
          <p className="mt-1 text-sm text-gray-500">
            Import a claims CSV to find prescriptions paid below cost. The file stays on the computer running this app. Do not use real patient data.
          </p>
        </div>
        <CSVUploader />
      </main>
    </div>
  );
}
