import type { Pharmacy } from '@/types';

/** The sample claims were filled between Dec 31, 2025 and Feb 25, 2026, so the demo treats this as today. */
export const DEMO_DATE = '2026-02-26';

/** A made-up pharmacy. Its state decides which state appeal law applies. */
export const SAMPLE_PHARMACY: Pharmacy = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Main Street Pharmacy',
  npi: '1234567890',
  ncpdp: '0123456',
  state: 'TN',
  contact_info: {
    phone: '(615) 555-0142',
    fax: '(615) 555-0143',
    email: 'appeals@example.com',
    address: '1247 Main Street, Nashville, TN 37203',
  },
  pms_type: 'PioneerRx',
  created_at: '2026-02-26T00:00:00.000Z',
};
