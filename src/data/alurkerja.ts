import type { OrgBinding } from '../lib/bpmn'

// ponytail: id statis dari instalasi lokal (workspace flowforge-demo, organisasi "Dinas Contoh", diperiksa 30 Nov).
// P0-3 menggantinya dengan GET /api/v1/compro/org-chart/tenant/{tenantId}/tree?organization_id=.
export const DEMO_ORG: OrgBinding = {
  organizationId: 1,
  roles: [
    { id: 1, name: 'Kepala Dinas' },
    { id: 2, name: 'Kepala Subbagian Umum' },
    { id: 3, name: 'Petugas Pelayanan' },
  ],
}
