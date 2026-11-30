// Validator struktural IR. Pesan error dikirim apa adanya ke LLM untuk diperbaiki (maks. 3 kali).
import { ProcessDraftSchema, stripNulls, type DataItemIR, type FlowElementIR, type ProcessDraft } from '../shared/ir'
import type { EventTrigger } from '../shared/types'

// Kombinasi posisi × trigger yang valid (matriks event BPMN 2.0).
const VALID: Record<string, readonly EventTrigger[]> = {
  start: ['none', 'message', 'timer', 'signal', 'conditional', 'multiple', 'parallelMultiple'],
  eventStart: ['message', 'timer', 'error', 'signal', 'conditional', 'compensation', 'escalation', 'multiple', 'parallelMultiple'],
  end: ['none', 'message', 'error', 'signal', 'compensation', 'escalation', 'cancel', 'terminate', 'multiple'],
  catch: ['message', 'timer', 'signal', 'conditional', 'link', 'multiple', 'parallelMultiple'],
  throw: ['none', 'message', 'signal', 'compensation', 'escalation', 'link', 'multiple'],
  boundary: ['message', 'timer', 'error', 'signal', 'conditional', 'compensation', 'escalation', 'cancel', 'multiple', 'parallelMultiple'],
}
const ALWAYS_INTERRUPTING: EventTrigger[] = ['error', 'compensation', 'cancel']

export type ParseResult = { ok: true; draft: ProcessDraft } | { ok: false; errors: string[] }

export function parseDraft(raw: unknown): ParseResult {
  const r = ProcessDraftSchema.safeParse(stripNulls(raw))
  if (r.success) return { ok: true, draft: mergeRedeclared(r.data) }
  return { ok: false, errors: r.error.issues.slice(0, 20).map((i) => `Skema: ${i.path.join('.')} → ${i.message}`) }
}

/** Cabang yang menulis ulang elemen yang sudah ada (id, jenis, dan nama sama) diubah menjadi lompatan `next` ke elemen itu. */
export function mergeRedeclared(d: ProcessDraft): ProcessDraft {
  const seen = new Map<string, FlowElementIR>()
  const visit = (els: FlowElementIR[] | undefined, owner?: { next?: string }) => {
    for (let i = 0; els && i < els.length; i++) {
      const e = els[i]
      const first = seen.get(e.id)
      if (first) {
        let tailSeen = true
        walkAll(els.slice(i), (x) => void (tailSeen &&= seen.has(x.id)))
        if (owner && !owner.next && first.kind === e.kind && first.name === e.name && tailSeen) {
          els.length = i
          owner.next = e.id
          return
        }
        continue
      }
      seen.set(e.id, e)
      visit(e.flow)
      for (const b of e.branches ?? []) visit(b.path, b)
      for (const b of e.boundaryEvents ?? []) visit(b.path, b)
    }
  }
  visit(d.flow)
  for (const es of d.eventSubProcesses ?? []) visit(es.flow)
  return d
}

export function validateDraft(d: ProcessDraft, segmentIds: string[]): string[] {
  const errs: string[] = []
  const segs = new Set(segmentIds)
  let ids = new Map<string, string>()
  const claim = (id: string, what: string) => {
    if (!id) errs.push(`${what} tanpa id.`)
    else if (ids.has(id)) errs.push(`ID duplikat "${id}" (${ids.get(id)} dan ${what}).`)
    else ids.set(id, what)
  }
  const actors = new Map(d.actors.map((a) => [a.id, a]))
  const parentIds = new Set(d.actors.map((a) => a.parentId).filter(Boolean))
  for (const a of d.actors) {
    claim(a.id, `aktor "${a.name}"`)
    if (a.parentId && (!actors.has(a.parentId) || actors.get(a.parentId)!.external)) errs.push(`Aktor "${a.id}": parentId "${a.parentId}" harus aktor internal yang ada.`)
    if (a.external && a.parentId) errs.push(`Aktor eksternal "${a.id}" tidak boleh punya parentId.`)
  }
  const fromOption = new Set<string>()
  for (const q of d.questions) for (const o of q.options) walkAll(o.flow, (e) => fromOption.add(e.id))
  const aboutIds = new Set(d.questions.map((q) => q.aboutId).filter(Boolean))
  const checkRefs = (id: string, refs: string[], what: string, optional = false) => {
    for (const r of refs) if (!segs.has(r)) errs.push(`${what} "${id}": sourceRefs "${r}" tidak ada di dokumen.`)
    if (!refs.length && !optional && !fromOption.has(id) && !aboutIds.has(id)) errs.push(`${what} "${id}" tidak punya sourceRefs. Beri rujukan segmen, atau buat pertanyaan dengan aboutId "${id}".`)
  }
  for (const a of d.actors) checkRefs(a.id, a.sourceRefs, 'Aktor')

  const fieldDefs = new Map<string, DataItemIR>()
  const addFields = (xs?: DataItemIR[]) =>
    xs?.forEach((x) => {
      const prev = fieldDefs.get(x.name)
      if (prev && prev.type !== x.type) errs.push(`Field "${x.name}" dipakai dengan tipe berbeda (${prev.type} dan ${x.type}). Di AlurKerja field bernama sama adalah satu variabel proses; samakan tipenya.`)
      if ((x.type === 'select' || x.type === 'radio') && (x.options?.length ?? 0) < 2) errs.push(`Field ${x.type} "${x.name}" wajib punya minimal 2 options.`)
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(x.name)) errs.push(`Nama field "${x.name}" harus berupa nama variabel (huruf, angka, garis bawah; tanpa spasi), mis. "status_verifikasi".`)
      if (!prev) fieldDefs.set(x.name, x)
    })
  addFields(d.start.inputs)
  walkAll(d.flow, (e) => addFields(e.inputs))
  for (const q of d.questions) for (const o of q.options) walkAll(o.flow, (e) => addFields(e.inputs))
  for (const es of d.eventSubProcesses ?? []) walkAll(es.flow, (e) => addFields(e.inputs))

  // Target `next` (loop maupun lompatan maju) membuat elemen tetap terjangkau walau elemen sebelumnya mengakhiri jalur.
  const jumpTargets = new Set<string>()
  const collectJumps = (els?: FlowElementIR[]) =>
    walkAll(els, (e) => {
      for (const b of e.branches ?? []) if (b.next) jumpTargets.add(b.next)
      for (const b of e.boundaryEvents ?? []) if (b.next) jumpTargets.add(b.next)
    })
  collectJumps(d.flow)
  for (const es of d.eventSubProcesses ?? []) collectJumps(es.flow)
  for (const q of d.questions) for (const o of q.options) collectJumps(o.flow)
  const gapQuestions = new Set<string>()
  walkAll(d.flow, (e) => e.kind === 'gap' && e.questionId && gapQuestions.add(e.questionId))
  for (const es of d.eventSubProcesses ?? []) walkAll(es.flow, (e) => e.kind === 'gap' && e.questionId && gapQuestions.add(e.questionId))

  const dataIds = new Set([...(d.dataObjects ?? []).map((x) => x.id), ...(d.dataStores ?? []).map((x) => x.id)])
  const linkThrow = new Set<string>()
  const linkCatch = new Set<string>()
  const nexts: { from: string; target: string }[] = []

  const actorOk = (e: { id: string; actorId?: string }, required: boolean, what: string) => {
    if (!e.actorId) {
      if (required) errs.push(`${what} "${e.id}" wajib punya actorId.`)
      return
    }
    const a = actors.get(e.actorId)
    if (!a) errs.push(`${what} "${e.id}": actorId "${e.actorId}" tidak ada di actors.`)
    else if (a.external) errs.push(`${what} "${e.id}" dikerjakan aktor eksternal "${a.id}". Pihak eksternal adalah pool black-box; pakai message flow, bukan task di lane.`)
    else if (parentIds.has(a.id)) errs.push(`${what} "${e.id}" ditaruh di lane induk "${a.id}". Taruh di salah satu lane anaknya.`)
  }
  const condOk = (owner: string, c?: { field: string; value?: unknown }) => {
    if (!c) return
    const f = fieldDefs.get(c.field)
    if (!f) return void errs.push(`Kondisi di "${owner}" memakai field "${c.field}" yang tidak ada di inputs task mana pun. Tambahkan field itu ke inputs task sebelum gateway.`)
    // Nilai kondisi harus cocok dengan key opsi form, karena AlurKerja menyimpan key opsi sebagai nilai variabel.
    if ((f.type === 'select' || f.type === 'radio') && f.options?.length && !f.options.map(String).includes(String(c.value)))
      errs.push(`Kondisi di "${owner}" membandingkan "${c.field}" dengan "${String(c.value)}", padahal options field itu: ${f.options.map((o) => `"${o}"`).join(', ')}. Pakai salah satu nilai options persis.`)
    if (f.type === 'checkbox' && !['true', 'false'].includes(String(c.value).toLowerCase())) errs.push(`Kondisi di "${owner}": field checkbox "${c.field}" hanya bernilai true/false.`)
    if (f.type === 'number' && isNaN(Number(c.value))) errs.push(`Kondisi di "${owner}": field number "${c.field}" harus dibandingkan dengan angka, bukan "${String(c.value)}".`)
  }
  const triggerOk = (pos: keyof typeof VALID, e: { id: string; trigger?: EventTrigger; triggers?: EventTrigger[]; timer?: unknown; condition?: unknown }) => {
    const t = e.trigger ?? 'none'
    if (!VALID[pos].includes(t)) errs.push(`Event "${e.id}": trigger "${t}" tidak valid untuk posisi ${pos}. Pilihan: ${VALID[pos].join(', ')}.`)
    if (t === 'timer' && !e.timer) errs.push(`Event "${e.id}" bertrigger timer wajib punya timer {type, value ISO 8601}.`)
    if (t === 'conditional' && !e.condition) errs.push(`Event "${e.id}" bertrigger conditional wajib punya condition.`)
    if ((t === 'multiple' || t === 'parallelMultiple') && (e.triggers?.length ?? 0) < 2) errs.push(`Event "${e.id}" bertrigger ${t} wajib punya minimal 2 triggers.`)
    if (e.condition) condOk(e.id, e.condition as { field: string; value?: unknown })
  }

  /** Cek satu urutan; kembalikan true bila alur bisa "jatuh" ke elemen sesudahnya. */
  const seq = (els: FlowElementIR[], scope: { inTransaction: boolean; inOption: boolean; eventStartOk?: boolean }): boolean => {
    let open = true
    els.forEach((e) => {
      claim(e.id, `elemen "${e.name}"`)
      if (!e.name?.trim() && e.kind !== 'gap' && !(e.kind === 'gateway' && e.gatewayType === 'and')) errs.push(`Elemen "${e.id}" wajib punya name (aturan BPMN label-required).`)
      if (!open && !jumpTargets.has(e.id) && !(e.kind === 'event' && e.mode === 'catch' && e.trigger === 'link'))
        errs.push(`Elemen "${e.id}" tidak terjangkau: elemen sebelumnya mengakhiri jalur dan tidak ada branch.next yang menuju ke sini. Pindahkan langkah ini ke dalam path cabang gateway yang memicunya.`)
      open = true
      const what = { task: 'Task', subProcess: 'Sub-process', callActivity: 'Call activity', event: 'Event', gateway: 'Gateway', end: 'End event', gap: 'Gap' }[e.kind]
      if (e.kind !== 'gap') checkRefs(e.id, e.sourceRefs, what, scope.inOption)
      if (e.kind === 'gap') {
        if (!e.questionId || !d.questions.some((q) => q.id === e.questionId)) errs.push(`Gap "${e.id}" wajib merujuk questionId yang ada.`)
        open = false
        return
      }
      if (e.kind === 'end') {
        triggerOk('end', e)
        if (e.trigger === 'cancel' && !scope.inTransaction) errs.push(`End event cancel "${e.id}" hanya boleh di dalam sub-process transaction.`)
        open = false
        return
      }
      if (e.kind === 'event') {
        const mode = e.mode ?? 'catch'
        triggerOk(mode, e)
        if (e.trigger === 'link') {
          const name = e.linkName || e.name
          ;(mode === 'throw' ? linkThrow : linkCatch).add(name)
          if (mode === 'throw') open = false
        }
        return
      }
      if (e.kind === 'gateway') {
        const t = e.gatewayType ?? 'xor'
        const br = e.branches ?? []
        if (br.length < 2) errs.push(`Gateway "${e.id}" wajib punya minimal 2 cabang.`)
        if (!/\?\s*$/.test(e.name) && t !== 'and') errs.push(`Nama gateway "${e.id}" harus kalimat tanya yang diakhiri "?".`)
        if (t === 'xor' || t === 'or') {
          const noCond = br.filter((b) => !b.condition)
          if (noCond.length > 1) errs.push(`Gateway "${e.id}": paling banyak satu cabang tanpa condition (cabang default). Ada ${noCond.length}.`)
          if (br.filter((b) => b.isDefault).length > 1) errs.push(`Gateway "${e.id}": hanya satu cabang boleh isDefault.`)
          for (const b of br) if (b.isDefault && b.condition) errs.push(`Gateway "${e.id}": cabang default "${b.label}" tidak boleh punya condition.`)
        }
        if (t === 'complex') errs.push(`Gateway "${e.id}" bertipe complex dilarang (aturan BPMN no-complex-gateway). Pakai xor, or, atau and; untuk aturan "minimal N dari M" catat hasilnya di task lalu pakai xor.`)
        if (t === 'and') for (const b of br) if (b.condition || b.isDefault) errs.push(`Parallel gateway "${e.id}": cabang "${b.label}" tidak boleh punya condition/isDefault.`)
        if (t === 'eventBased')
          for (const b of br) {
            const f = b.path[0]
            const okFirst = f && ((f.kind === 'event' && (f.mode ?? 'catch') === 'catch' && ['message', 'timer', 'signal', 'conditional'].includes(f.trigger ?? '')) || (f.kind === 'task' && f.taskType === 'receive'))
            if (!okFirst) errs.push(`Event-based gateway "${e.id}": cabang "${b.label}" harus diawali catch event (message/timer/signal/conditional) atau receive task.`)
          }
        const emptyFall = br.filter((b) => !b.path.length && !b.next)
        if (emptyFall.length > 1)
          errs.push(`Gateway "${e.id}": ${emptyFall.length} cabang kosong tanpa next (${emptyFall.map((b) => b.label).join(', ')}). Isi path cabang dengan langkah yang terjadi pada cabang itu (mis. task pengembalian, end, atau gap), atau pakai next untuk loop.`)
        let anyFall = false
        for (const b of br) {
          if (!b.label) errs.push(`Gateway "${e.id}": setiap cabang wajib punya label.`)
          checkRefs(`${e.id}/${b.label}`, b.sourceRefs, 'Cabang', true)
          condOk(`${e.id}/${b.label}`, b.condition)
          const falls = seq(b.path, scope)
          if (b.next && t === 'and' && !ids.has(b.next))
            errs.push(`Parallel gateway "${e.id}": cabang "${b.label}" tidak boleh melompat maju lewat next. Taruh langkahnya di path cabang; compiler membuat join otomatis.`)
          if (b.next) {
            if (!falls) errs.push(`Gateway "${e.id}": cabang "${b.label}" punya next tetapi jalurnya sudah berakhir.`)
            nexts.push({ from: `${e.id}/${b.label}`, target: b.next })
          } else if (falls) anyFall = true
          // parallel-gateway-balanced: setiap split AND harus disinkronkan oleh join, jadi semua cabang harus bertemu kembali.
          if (t === 'and' && !b.next && !falls)
            errs.push(`Parallel gateway "${e.id}": cabang "${b.label}" berakhir sendiri, sehingga split tidak punya join (aturan parallel-gateway-balanced). Semua cabang paralel harus bertemu kembali; taruh end event sesudah gateway, bukan di dalam cabang.`)
        }
        open = anyFall
        return
      }
      // activity
      if (e.kind === 'task' || e.kind === 'subProcess' || e.kind === 'callActivity') actorOk(e, true, what)
      if (e.kind === 'callActivity' && !e.calledElement) errs.push(`Call activity "${e.id}" wajib punya calledElement (kunci proses/SOP yang dipanggil).`)
      if (e.kind === 'task' && e.inputs?.length && (e.taskType ?? 'user') !== 'user') errs.push(`Task "${e.id}" bertipe ${e.taskType} tidak boleh punya inputs; hanya user task yang punya form.`)
      if (e.kind === 'subProcess') {
        if (!e.flow?.length) errs.push(`Sub-process "${e.id}" wajib punya flow di dalamnya.`)
        else if (e.subType !== 'adHoc' && seq(e.flow, { ...scope, inTransaction: e.subType === 'transaction' }))
          errs.push(`Flow di dalam sub-process "${e.id}" harus diakhiri end event.`)
        else if (e.subType === 'adHoc') for (const x of e.flow) if (x.kind !== 'task') errs.push(`Ad-hoc sub-process "${e.id}" hanya boleh berisi task.`)
      }
      for (const x of [...(e.reads ?? []), ...(e.writes ?? [])]) if (!dataIds.has(x)) errs.push(`Elemen "${e.id}" merujuk data "${x}" yang tidak ada di dataObjects/dataStores.`)
      for (const bd of e.boundaryEvents ?? []) {
        claim(bd.id, `boundary event "${bd.name}"`)
        checkRefs(bd.id, bd.sourceRefs, 'Boundary event', scope.inOption)
        triggerOk('boundary', bd)
        if (ALWAYS_INTERRUPTING.includes(bd.trigger) && !bd.interrupting) errs.push(`Boundary "${bd.id}" bertrigger ${bd.trigger} harus interrupting.`)
        if (bd.trigger === 'cancel' && e.subType !== 'transaction') errs.push(`Boundary cancel "${bd.id}" hanya boleh menempel pada sub-process transaction.`)
        if (bd.trigger === 'compensation') {
          if (bd.path.length !== 1 || bd.path[0].kind !== 'task') errs.push(`Boundary compensation "${bd.id}": path harus tepat satu task kompensasi.`)
          for (const x of bd.path) claim(x.id, `task kompensasi "${x.name}"`)
          continue
        }
        const falls = seq(bd.path, scope)
        if (bd.next) {
          if (!falls) errs.push(`Boundary "${bd.id}" punya next tetapi jalurnya sudah berakhir.`)
          nexts.push({ from: bd.id, target: bd.next })
        }
      }
      if (e.kind === 'task' && (e.marker === 'miParallel' || e.marker === 'miSequential') && !e.collection)
        errs.push(`Task multi-instance "${e.id}" wajib punya collection (nama variabel daftar item).`)
    })
    return open
  }

  claim(d.start.id, 'start event')
  checkRefs(d.start.id, d.start.sourceRefs, 'Start event')
  triggerOk('start', d.start)
  actorOk({ id: d.start.id, actorId: d.start.actorId }, true, 'Start event')
  if (seq(d.flow, { inTransaction: false, inOption: false })) errs.push('Alur utama (flow) harus diakhiri end event atau gap di setiap jalurnya.')
  for (const es of d.eventSubProcesses ?? []) {
    claim(es.id, `event sub-process "${es.name}"`)
    checkRefs(es.id, es.sourceRefs, 'Event sub-process')
    actorOk(es, true, 'Event sub-process')
    triggerOk('eventStart', es)
    if (es.trigger === 'error' && !es.interrupting) errs.push(`Event sub-process "${es.id}" bertrigger error harus interrupting.`)
    if (seq(es.flow, { inTransaction: false, inOption: false })) errs.push(`Flow event sub-process "${es.id}" harus diakhiri end event.`)
  }
  for (const q of d.questions) {
    if (q.options.length < 2) errs.push(`Pertanyaan "${q.id}" wajib punya minimal dua opsi jawaban.`)
    if (gapQuestions.has(q.id))
      for (const o of q.options)
        if (!o.flow?.length) errs.push(`Pertanyaan "${q.id}" punya gap, jadi opsi "${o.id}" wajib berisi flow pengganti gap (diakhiri end atau next).`)
    for (const o of q.options) {
      for (const a of o.actors ?? []) if (!actors.has(a.id)) actors.set(a.id, a)
      // Opsi saling eksklusif: ID boleh sama antar-opsi, tapi tidak boleh bentrok dengan alur utama.
      const saved = ids
      ids = new Map(saved)
      if (o.flow?.length) seq(o.flow, { inTransaction: false, inOption: true })
      ids = saved
    }
  }
  for (const x of d.dataObjects ?? []) {
    claim(x.id, `data object "${x.name}"`)
    checkRefs(x.id, x.sourceRefs, 'Data object')
  }
  for (const x of d.dataStores ?? []) {
    claim(x.id, `data store "${x.name}"`)
    checkRefs(x.id, x.sourceRefs, 'Data store')
  }
  for (const x of d.annotations ?? []) {
    claim(x.id, 'annotation')
    if (!ids.has(x.attachTo)) errs.push(`Annotation "${x.id}": attachTo "${x.attachTo}" tidak ada.`)
  }
  for (const x of d.groups ?? []) {
    claim(x.id, `group "${x.name}"`)
    for (const m of x.members) if (!ids.has(m)) errs.push(`Group "${x.id}": anggota "${m}" tidak ada.`)
  }
  for (const m of d.messages ?? []) {
    claim(m.id, `message flow "${m.name}"`)
    const ext = (x: string) => actors.get(x)?.external === true
    for (const end of [m.from, m.to]) {
      if (!ids.has(end)) errs.push(`Message flow "${m.id}": "${end}" tidak ada.`)
      else if (actors.has(end) && !actors.get(end)!.external)
        errs.push(`Message flow "${m.id}": "${end}" adalah aktor internal (lane). Pakai id elemen (task/event/start/end) yang mengirim atau menerima pesan.`)
    }
    if (ext(m.from) === ext(m.to)) errs.push(`Message flow "${m.id}" harus menghubungkan elemen proses internal dengan aktor eksternal (pool).`)
    if (!m.name) errs.push(`Message flow "${m.id}" wajib diberi nama isi pesan.`)
  }
  for (const n of nexts) if (!ids.has(n.target)) errs.push(`"${n.from}": next "${n.target}" tidak merujuk elemen yang ada.`)
  for (const name of linkThrow) if (!linkCatch.has(name)) errs.push(`Link throw "${name}" tidak punya link catch dengan nama sama.`)
  for (const q of d.questions) if (q.aboutId && !ids.has(q.aboutId)) errs.push(`Pertanyaan "${q.id}": aboutId "${q.aboutId}" tidak ada.`)
  // lane-has-activity: setiap lane (aktor internal) yang muncul di diagram harus mengerjakan minimal satu aktivitas.
  const workers = new Set<string>()
  const users = new Map<string, string>()
  const scan = (els?: FlowElementIR[]) =>
    walkAll(els, (e) => {
      if (!e.actorId) return
      if (e.kind === 'task' || e.kind === 'subProcess' || e.kind === 'callActivity') workers.add(e.actorId)
      else if (!users.has(e.actorId)) users.set(e.actorId, e.id)
    })
  scan(d.flow)
  for (const es of d.eventSubProcesses ?? []) {
    workers.add(es.actorId)
    scan(es.flow)
  }
  for (const q of d.questions) for (const o of q.options) scan(o.flow)
  const first = d.flow[0]
  if (!(first && ['task', 'subProcess', 'callActivity'].includes(first.kind)) && !users.has(d.start.actorId)) users.set(d.start.actorId, d.start.id)
  for (const [actor, el] of users)
    if (!workers.has(actor) && actors.get(actor) && !actors.get(actor)!.external && !parentIds.has(actor))
      errs.push(`Aktor "${actor}" hanya memegang event/gateway (mis. "${el}") tanpa satu pun task/sub-process (aturan lane-has-activity). Pindahkan elemen itu ke aktor yang mengerjakan langkah di sekitarnya.`)
  return [...new Set(errs)]
}

function walkAll(els: FlowElementIR[] | undefined, fn: (e: FlowElementIR) => void) {
  for (const e of els ?? []) {
    fn(e)
    walkAll(e.flow, fn)
    for (const b of e.branches ?? []) walkAll(b.path, fn)
    for (const b of e.boundaryEvents ?? []) walkAll(b.path, fn)
  }
}

/**
 * Aturan message-*-has-*-message-flow (bpmn.id/rules): message start/catch wajib menerima message flow,
 * message throw/end wajib mengirim message flow. Dicek di tahap 2 karena messages baru ditulis di sana.
 */
export function validateMessageFlows(d: ProcessDraft): string[] {
  const errs: string[] = []
  const msgs = d.messages ?? []
  const into = (id: string) => msgs.some((m) => m.to === id)
  const from = (id: string) => msgs.some((m) => m.from === id)
  const need = (id: string, dir: 'in' | 'out', what: string) => {
    if (dir === 'in' && !into(id)) errs.push(`${what} "${id}" bertrigger message tetapi tidak ada message flow masuk (to: "${id}") dari aktor eksternal. Tambahkan di messages, atau ganti trigger bila tidak ada pengirim.`)
    if (dir === 'out' && !from(id)) errs.push(`${what} "${id}" bertrigger message tetapi tidak ada message flow keluar (from: "${id}") ke aktor eksternal. Tambahkan di messages, atau ganti trigger bila tidak ada penerima.`)
  }
  if (d.start.trigger === 'message') need(d.start.id, 'in', 'Start event')
  for (const es of d.eventSubProcesses ?? []) if (es.trigger === 'message') need(es.id, 'in', 'Event sub-process')
  const scan = (els?: FlowElementIR[]) =>
    walkAll(els, (e) => {
      if (e.trigger !== 'message') return
      if (e.kind === 'end') need(e.id, 'out', 'End event')
      else if (e.kind === 'event') need(e.id, (e.mode ?? 'catch') === 'catch' ? 'in' : 'out', 'Intermediate event')
    })
  scan(d.flow)
  for (const es of d.eventSubProcesses ?? []) scan(es.flow)
  for (const q of d.questions) for (const o of q.options) scan(o.flow)
  return errs
}
