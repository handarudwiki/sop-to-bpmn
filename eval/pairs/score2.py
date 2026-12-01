import json, re, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from score import toks, sim as sim0, cover as cover0, f1, EVENTS, stem
def verbs(t):
    ws = [stem(w) for w in re.findall(r'[a-z0-9]+', t.lower()) if w not in ('dan', 'serta')]
    return set(ws[:1]) | {stem(w) for w in re.findall(r'\b(?:dan|serta)\s+([a-z]+)', t.lower())}
def vfac(a, b): return 1.0 if verbs(a) & verbs(b) else 0.6
def sim(a, b): return sim0(a, b) * vfac(a, b)
def cover(a, b): return cover0(a, b) * vfac(a, b)
def score(pid):
    gold = json.load(open(f'{pid}.gold.json')); out = json.load(open(f'{pid}.out.json')); g = out['graph']
    lanes = {l['id']: l for l in g['lanes']}
    ids = {n['id']: n for n in g['nodes']}
    tasks = [n for n in g['nodes'] if n['kind'] in ('task', 'subProcess', 'callActivity')]
    G = gold['tasks']
    def lname1(n): l = lanes.get(n.get('lane')) or {}; return l.get('name', '') + ' ' + l.get('role', '')
    bonus = lambda actor, n: 0.15 if actor and (sim(actor, lname1(n)) >= 0.5 or actor.lower() in lname1(n).lower()) else 0
    pairs = sorted(((sim(gt[0], n['label']) + bonus(gt[1], n), i, n['id']) for i, gt in enumerate(G) for n in tasks), reverse=True)
    node_of, used = {}, set()
    for s, i, nid in pairs:
        if s >= 0.42 and i not in node_of and nid not in used: node_of[i] = nid; used.add(nid)
    exact = dict(node_of)
    kind = {i: 'tugas' for i in node_of}
    def lname0(n): l = lanes.get(n.get('lane')) or {}; return l.get('name', '') + ' ' + l.get('role', '')
    same_actor = lambda actor, n: not actor or sim(actor, lname0(n)) >= 0.5 or actor.lower() in lname0(n).lower()
    lane_names = [((l.get('name') or '') + ' ' + (l.get('role') or '')) for l in g['lanes']]
    external = lambda actor: bool(actor) and not any(sim0(actor, x) >= 0.5 or actor.lower() in x.lower() for x in lane_names)
    for i, gt in enumerate(G):  # langkah pihak eksternal (tanpa lane di BPMN) sebagai event/pesan
        if i in node_of or not external(gt[1]): continue
        best = max(((cover0(gt[0], n['label']), n['id']) for n in g['nodes'] if n['kind'] in EVENTS and n['id'] not in node_of.values()), default=(0, None))
        if best[0] >= 0.5: node_of[i] = best[1]; kind[i] = 'event'
    for i, gt in enumerate(G):  # satu baris SOP = dua tugas rujukan (granularitas berbeda), pelaksana sama
        if i in node_of: continue
        best = max(((cover(gt[0], n['label']), n['id']) for n in tasks if same_actor(gt[1], n)), default=(0, None))
        if best[0] >= 0.6: node_of[i] = best[1]; kind[i] = 'gabung'
    out_e = {}
    for e in g['edges']: out_e.setdefault(e['from'], []).append(e['to'])
    step_nodes = set(node_of.values())
    def nxt(src):
        seen, st, res = set(), list(out_e.get(src, [])), set()
        while st:
            x = st.pop()
            if x in seen: continue
            seen.add(x)
            if x in step_nodes: res.add(x)
            else: st += out_e.get(x, [])
        return res
    ge = [tuple(e) for e in gold['edges']]
    sat = sum(1 for a, b in ge if a in node_of and b in node_of and (node_of[a] == node_of[b] or node_of[b] in nxt(node_of[a])))
    rev = {}
    for i, nid in node_of.items(): rev.setdefault(nid, set()).add(i)
    oe = {(a, b) for a in step_nodes for b in nxt(a) if b in step_nodes and a != b}
    ok_out = sum(1 for a, b in oe if any((x, y) in set(ge) for x in rev[a] for y in rev[b]))
    fP, fR, fF = f1(ok_out, len(oe), len(ge)); fR = sat / len(ge) if ge else 0; fF = 2 * fP * fR / (fP + fR) if fP + fR else 0
    gw_ok = 0
    for gw in gold['gateways']:
        a = node_of.get(gw['after']); tg = [node_of.get(t) for t in gw['targets']]
        if a is None or None in tg: continue
        has_x = any(ids.get(x, {}).get('kind') in ('xor', 'or') for x in out_e.get(a, [])) or any(ids.get(y, {}).get('kind') in ('xor', 'or') for x in out_e.get(a, []) for y in out_e.get(x, []))
        reach = nxt(a)
        if has_x and all(t in reach or t == a for t in tg): gw_ok += 1
    def lname(nid): n = ids[nid]; l = lanes.get(n.get('lane')) or {}; return l.get('name', '') + ' ' + l.get('role', '')
    lane_pairs = [(i, nid) for i, nid in node_of.items() if kind[i] != 'event' and G[i][1]]
    lane_ok = sum(1 for i, nid in lane_pairs if sim(G[i][1], lname(nid)) >= 0.5 or G[i][1].lower() in lname(nid).lower())
    has_sla = any(t[2] for t in G)
    sla_pairs = [(i, nid) for i, nid in node_of.items() if kind[i] != 'event' and G[i][2]]
    sla_ok = sum(1 for i, nid in sla_pairs if re.search(r'\b%d\s*menit' % G[i][2], ids[nid].get('sla') or ''))
    dobj = [n['label'] for n in g['nodes'] if n['kind'] in ('dataObject', 'dataStore')]
    d_ok = sum(1 for d in gold['dataObjects'] if any(sim(d, x) >= 0.5 for x in dobj))
    extra = [n['label'] for n in tasks if n['id'] not in step_nodes]
    mapping = {G[i][0][:45]: (kind[i], ids[nid]['label'][:45]) for i, nid in node_of.items()}
    return dict(id=pid, peta=mapping, name=gold['name'], detik=out.get('sec'), langkah=f"{len(node_of)}/{len(G)}", rincian={k: sum(1 for v in kind.values() if v == k) for k in ('tugas', 'gabung', 'event')},
                tugas_tambahan=extra, pelaksana=f"{lane_ok}/{len(lane_pairs)}", alur_recall=round(fR, 2), alur_presisi=round(fP, 2), alur_F1=round(fF, 2),
                keputusan=f"{gw_ok}/{len(gold['gateways'])}", sla=(f"{sla_ok}/{len(sla_pairs)}" if has_sla else 'n/a'),
                data=(f"{d_ok}/{len(gold['dataObjects'])}" if gold['dataObjects'] else 'n/a'), lint_error=sum(1 for i in out.get('lint', []) if i.get('severity') == 'error'),
                pertanyaan=len(out['extraction'].get('questions', [])), tidak_tercakup=[G[i][0] for i in range(len(G)) if i not in node_of])
if __name__ == '__main__':
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    for pid in sys.argv[1:]: print(json.dumps(score(pid), ensure_ascii=False))
