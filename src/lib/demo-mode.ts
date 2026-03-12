import type { Pharmacy } from '@/types';

export function isDemoMode(): boolean {
  return process.env['NEXT_PUBLIC_DEMO_MODE'] === 'true';
}

export function getDemoPharmacy(): Pharmacy {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Main Street Pharmacy',
    npi: '1234567890',
    state: 'TN',
    contact_info: {
      phone: '615-555-0123',
      email: 'demo@mainstreetpharmacy.com',
      fax: '615-555-0124',
      address: '123 Main Street, Nashville, TN 37201',
    },
    pms_type: 'PioneerRx',
    created_at: new Date().toISOString(),
  };
}
