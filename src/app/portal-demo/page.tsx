import PortalDemo from '@/components/PortalDemo';

// Not linked from the navigation: it needs an API key and has not been tested since March 2026
export const dynamic = 'force-dynamic';

export default function PortalDemoPage() {
  return (
    <main className="min-h-screen bg-gray-50 px-4 py-8">
      <PortalDemo hasKey={Boolean(process.env['TINYFISH_API_KEY'])} />
    </main>
  );
}
