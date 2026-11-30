// Fixture IR yang memakai semua notasi BPMN; dipakai check-notation dan check-lint.
import type { ProcessDraft } from '../shared/ir'

const R = (...x: string[]) => x

export const fixture: ProcessDraft = {
  name: 'Uji Semua Notasi',
  actors: [
    { id: 'a_unit', name: 'Bagian Layanan', external: false, sourceRefs: R('S1') },
    { id: 'a_cs', name: 'Petugas', external: false, parentId: 'a_unit', orgRole: 'Customer Service Officer', matchScore: 0.9, matchReason: 'uji', sourceRefs: R('S1') },
    { id: 'a_spv', name: 'Supervisor', external: false, parentId: 'a_unit', sourceRefs: R('S2') },
    { id: 'a_sys', name: 'Sistem', external: false, sourceRefs: R('S3') },
    { id: 'a_nas', name: 'Nasabah', external: true, sourceRefs: R('S1') },
    { id: 'a_bank', name: 'Bank Mitra', external: true, sourceRefs: R('S9') },
  ],
  start: {
    id: 'st',
    name: 'Permohonan Diterima',
    actorId: 'a_cs',
    trigger: 'message',
    inputs: [{ name: 'ktp', label: 'KTP', type: 'file', required: true, sourceRefs: R('S1') }],
    sourceRefs: R('S1'),
  },
  flow: [
    {
      kind: 'task',
      id: 't_input',
      name: 'Input Data Pemohon',
      actorId: 'a_cs',
      taskType: 'user',
      sla: '15 menit',
      inputs: [
        { name: 'lengkap', label: 'Lengkap?', type: 'select', required: true, options: ['ya', 'tidak'], sourceRefs: R('S2') },
        { name: 'nominal', label: 'Nominal', type: 'number', currency: true, required: true, sourceRefs: R('S2') },
        { name: 'email_pemohon', label: 'Email Pemohon', type: 'email', required: true, sourceRefs: R('S2') },
        { name: 'tanggal_pengajuan', label: 'Tanggal Pengajuan', type: 'date', required: true, sourceRefs: R('S2') },
        { name: 'jaminan', label: 'Ada Jaminan?', type: 'radio', required: true, options: ['ya', 'tidak'], sourceRefs: R('S2') },
        { name: 'setuju_syarat', label: 'Setuju Syarat & Ketentuan', type: 'checkbox', required: false, sourceRefs: R('S2') },
        { name: 'catatan', label: 'Catatan', type: 'longtext', required: false, sourceRefs: R('S2') },
      ],
      writes: ['do_form'],
      boundaryEvents: [
        { id: 'b_timer', name: 'Lewat 1 Hari', trigger: 'timer', interrupting: false, timer: { type: 'duration', value: 'P1D' }, sourceRefs: R('S2'), path: [{ kind: 'task', id: 't_ingat', name: 'Kirim Pengingat', actorId: 'a_sys', taskType: 'service', sourceRefs: R('S2') }, { kind: 'end', id: 'e_ingat', name: 'Pengingat Terkirim', sourceRefs: R('S2') }] },
      ],
      sourceRefs: R('S2'),
    },
    {
      kind: 'gateway',
      id: 'g_lengkap',
      name: 'Berkas Lengkap?',
      actorId: 'a_cs',
      gatewayType: 'xor',
      sourceRefs: R('S3'),
      branches: [
        { label: 'Tidak', condition: { field: 'lengkap', op: 'eq', value: 'tidak' }, sourceRefs: R('S3'), path: [{ kind: 'task', id: 't_tanda', name: 'Tandatangani Surat Pengembalian', actorId: 'a_cs', taskType: 'manual', sourceRefs: R('S3') }], next: 't_input' },
        { label: 'Ya', isDefault: true, sourceRefs: R('S3'), path: [] },
      ],
    },
    {
      kind: 'gateway',
      id: 'g_par',
      name: 'Proses Paralel',
      actorId: 'a_sys',
      gatewayType: 'and',
      sourceRefs: R('S4'),
      branches: [
        { label: 'Skor', sourceRefs: R('S4'), path: [{ kind: 'task', id: 't_skor', name: 'Hitung Skor Risiko', actorId: 'a_sys', taskType: 'script', sourceRefs: R('S4') }] },
        { label: 'Aturan', sourceRefs: R('S4'), path: [{ kind: 'task', id: 't_rule', name: 'Tentukan Tingkat Risiko', actorId: 'a_sys', taskType: 'businessRule', reads: ['ds_crm'], sourceRefs: R('S4') }] },
      ],
    },
    {
      kind: 'gateway',
      id: 'g_or',
      name: 'Verifikasi Apa Saja?',
      actorId: 'a_spv',
      gatewayType: 'or',
      sourceRefs: R('S5'),
      branches: [
        { label: 'Nominal > 500 juta', condition: { field: 'nominal', op: 'gt', value: 500000000 }, sourceRefs: R('S5'), path: [{ kind: 'task', id: 't_aset', name: 'Verifikasi Aset', actorId: 'a_spv', taskType: 'user', marker: 'miParallel', collection: 'daftar_aset', sourceRefs: R('S5') }] },
        { label: 'Selalu', isDefault: true, sourceRefs: R('S5'), path: [{ kind: 'task', id: 't_kerja', name: 'Verifikasi Pekerjaan', actorId: 'a_spv', taskType: 'user', marker: 'loop', sourceRefs: R('S5') }] },
      ],
    },
    {
      kind: 'subProcess',
      id: 'sp_trx',
      name: 'Pencairan Dana',
      actorId: 'a_sys',
      subType: 'transaction',
      sourceRefs: R('S6'),
      flow: [
        { kind: 'task', id: 't_debet', name: 'Debet Rekening', actorId: 'a_sys', taskType: 'service', sourceRefs: R('S6') },
        { kind: 'end', id: 'e_trx', name: 'Dana Cair', sourceRefs: R('S6') },
      ],
      boundaryEvents: [
        { id: 'b_cancel', name: 'Transaksi Dibatalkan', trigger: 'cancel', interrupting: true, sourceRefs: R('S6'), path: [{ kind: 'end', id: 'e_batal', name: 'Pencairan Batal', trigger: 'terminate', sourceRefs: R('S6') }] },
      ],
    },
    {
      kind: 'task',
      id: 't_bayar',
      name: 'Proses Pembayaran',
      actorId: 'a_sys',
      taskType: 'service',
      sourceRefs: R('S7'),
      boundaryEvents: [
        { id: 'b_err', name: 'Pembayaran Gagal', trigger: 'error', interrupting: true, code: 'PAY_FAIL', sourceRefs: R('S7'), path: [{ kind: 'end', id: 'e_gagal', name: 'Pembayaran Gagal', trigger: 'error', code: 'PAY_FAIL', sourceRefs: R('S7') }] },
        { id: 'b_comp', name: 'Batalkan Pembayaran', trigger: 'compensation', interrupting: true, sourceRefs: R('S7'), path: [{ kind: 'task', id: 't_refund', name: 'Kembalikan Dana', actorId: 'a_sys', taskType: 'service', sourceRefs: R('S7') }] },
        { id: 'b_esc', name: 'Butuh Persetujuan', trigger: 'escalation', interrupting: false, code: 'NEED_APPROVAL', sourceRefs: R('S7'), path: [{ kind: 'event', id: 'ev_sig', name: 'Sinyal Eskalasi', mode: 'throw', trigger: 'signal', sourceRefs: R('S7') }, { kind: 'end', id: 'e_esc', name: 'Eskalasi Dicatat', sourceRefs: R('S7') }] },
      ],
    },
    { kind: 'callActivity', id: 'ca_kyc', name: 'Jalankan KYC Standar', actorId: 'a_spv', calledElement: 'kyc_standar', sourceRefs: R('S8') },
    {
      kind: 'subProcess',
      id: 'sp_adhoc',
      name: 'Lengkapi Catatan',
      actorId: 'a_spv',
      subType: 'adHoc',
      sourceRefs: R('S8'),
      flow: [
        { kind: 'task', id: 't_c1', name: 'Catat Riwayat', actorId: 'a_spv', taskType: 'user', sourceRefs: R('S8') },
        { kind: 'task', id: 't_c2', name: 'Foto Dokumen', actorId: 'a_spv', taskType: 'manual', sourceRefs: R('S8') },
      ],
    },
    { kind: 'task', id: 't_kirim', name: 'Kirim Surat Penawaran', actorId: 'a_cs', taskType: 'send', sourceRefs: R('S9') },
    {
      kind: 'gateway',
      id: 'g_ev',
      name: 'Tanggapan Nasabah?',
      actorId: 'a_cs',
      gatewayType: 'eventBased',
      sourceRefs: R('S10'),
      branches: [
        { label: 'Diterima', sourceRefs: R('S10'), path: [{ kind: 'task', id: 't_terima', name: 'Terima Persetujuan Nasabah', actorId: 'a_cs', taskType: 'receive', sourceRefs: R('S10') }] },
        { label: '14 hari', sourceRefs: R('S10'), path: [{ kind: 'event', id: 'ev_14', name: '14 Hari', mode: 'catch', trigger: 'timer', timer: { type: 'duration', value: 'P14D' }, sourceRefs: R('S10') }, { kind: 'end', id: 'e_kedaluwarsa', name: 'Penawaran Kedaluwarsa', sourceRefs: R('S10') }] },
        { label: 'Sinyal', sourceRefs: R('S10'), path: [{ kind: 'event', id: 'ev_sinyal', name: 'Kebijakan Berubah', mode: 'catch', trigger: 'signal', sourceRefs: R('S10') }, { kind: 'end', id: 'e_kebijakan', name: 'Penawaran Ditarik', trigger: 'signal', sourceRefs: R('S10') }] },
        { label: 'Kondisi', sourceRefs: R('S10'), path: [{ kind: 'event', id: 'ev_kond', name: 'Saldo Cukup', mode: 'catch', trigger: 'conditional', condition: { field: 'nominal', op: 'ge', value: 0 }, sourceRefs: R('S10') }, { kind: 'end', id: 'e_kond', name: 'Saldo Tercatat', sourceRefs: R('S10') }] },
      ],
    },
    { kind: 'gateway', id: 'g_cx', name: 'Disetujui Komite?', actorId: 'a_spv', gatewayType: 'xor', sourceRefs: R('S11'), branches: [
      { label: 'Ya', condition: { field: 'lengkap', op: 'eq', value: 'ya' }, sourceRefs: R('S11'), path: [] },
      { label: 'Tidak', isDefault: true, sourceRefs: R('S11'), path: [{ kind: 'end', id: 'e_tolak', name: 'Pengajuan Ditolak', trigger: 'message', sourceRefs: R('S11') }] },
    ] },
    { kind: 'event', id: 'ev_lt', name: 'Ke Halaman 2', mode: 'throw', trigger: 'link', linkName: 'hal2', sourceRefs: R('S12') },
    { kind: 'event', id: 'ev_lc', name: 'Dari Halaman 1', mode: 'catch', trigger: 'link', linkName: 'hal2', sourceRefs: R('S12') },
    { kind: 'event', id: 'ev_msg', name: 'Dokumen Asli Diterima', mode: 'catch', trigger: 'message', sourceRefs: R('S13') },
    { kind: 'event', id: 'ev_esc', name: 'Laporkan ke Kepala Cabang', mode: 'throw', trigger: 'escalation', code: 'LAPOR', sourceRefs: R('S13') },
    { kind: 'task', id: 't_arsip', name: 'Arsipkan Berkas', actorId: 'a_cs', taskType: 'manual', marker: 'miSequential', collection: 'berkas', writes: ['ds_arsip'], sourceRefs: R('S14') },
    { kind: 'gap', id: 'gap_akhir', name: 'Lalu apa?', questionId: 'q1', sourceRefs: [] },
  ],
  eventSubProcesses: [
    { id: 'esp_batal', name: 'Pembatalan oleh Nasabah', actorId: 'a_cs', trigger: 'message', interrupting: true, sourceRefs: R('S15'), flow: [{ kind: 'task', id: 't_catat_batal', name: 'Catat Pembatalan', actorId: 'a_cs', taskType: 'user', sourceRefs: R('S15') }, { kind: 'end', id: 'e_dibatalkan', name: 'Permohonan Dibatalkan', sourceRefs: R('S15') }] },
  ],
  dataObjects: [
    { id: 'do_form', name: 'Formulir Permohonan', state: 'Diisi', io: 'none', sourceRefs: R('S2') },
    { id: 'do_in', name: 'Data Pemohon', io: 'input', sourceRefs: R('S1') },
  ],
  dataStores: [
    { id: 'ds_crm', name: 'Sistem CRM', sourceRefs: R('S4') },
    { id: 'ds_arsip', name: 'Arsip Elektronik', sourceRefs: R('S14') },
  ],
  messages: [
    { id: 'm1', from: 'a_nas', to: 'st', name: 'Formulir Permohonan', sourceRefs: R('S1') },
    { id: 'm2', from: 't_kirim', to: 'a_nas', name: 'Surat Penawaran', sourceRefs: R('S9') },
    { id: 'm3', from: 'a_nas', to: 't_terima', name: 'Persetujuan Nasabah', sourceRefs: R('S10') },
    { id: 'm4', from: 't_bayar', to: 'a_bank', name: 'Instruksi Transfer', sourceRefs: R('S7') },
    { id: 'm5', from: 'a_nas', to: 'ev_msg', name: 'Dokumen Asli', sourceRefs: R('S13') },
    { id: 'm6', from: 'e_tolak', to: 'a_nas', name: 'Surat Penolakan', sourceRefs: R('S11') },
    { id: 'm7', from: 'a_nas', to: 'esp_batal', name: 'Permintaan Pembatalan', sourceRefs: R('S15') },
  ],
  annotations: [{ id: 'an1', text: 'Berdasarkan POJK 6/2022 tentang Perlindungan Konsumen', attachTo: 't_input', sourceRefs: R('S2') }],
  groups: [{ id: 'gr1', name: 'Fase Verifikasi', members: ['t_aset', 't_kerja'], sourceRefs: R('S5') }],
  questions: [
    {
      id: 'q1',
      aboutId: 't_arsip',
      text: 'Apa yang terjadi setelah berkas diarsipkan?',
      why: 'S14 tidak menyebut akhir proses.',
      sourceRefs: R('S14'),
      options: [
        { id: 'a', label: 'Proses selesai', hint: 'End event', flow: [{ kind: 'end', id: 'e_selesai', name: 'Permohonan Selesai', sourceRefs: [] }] },
        {
          id: 'b',
          label: 'Diperiksa auditor',
          hint: 'Lane baru Auditor',
          actors: [{ id: 'a_aud', name: 'Auditor', external: false, sourceRefs: [] }],
          flow: [
            { kind: 'task', id: 't_audit', name: 'Audit Berkas', actorId: 'a_aud', taskType: 'user', sourceRefs: [] },
            { kind: 'end', id: 'e_audit', name: 'Berkas Diaudit', sourceRefs: [] },
          ],
        },
      ],
    },
  ],
}
