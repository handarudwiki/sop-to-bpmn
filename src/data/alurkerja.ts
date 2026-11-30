import type { OrgBinding } from '../../shared/bpmn'

// Id statis AlurKerja lokal (flowforge-demo, Dinas Contoh); dipakai sebelum masuk dengan AlurKerja.
export const DEMO_ORG: OrgBinding = {
  organizationId: 1,
  organizationName: 'Dinas Contoh',
  roles: [
    { id: 1, name: 'Kepala Dinas' },
    { id: 2, name: 'Kepala Subbagian Umum' },
    { id: 3, name: 'Petugas Pelayanan' },
  ],
}
