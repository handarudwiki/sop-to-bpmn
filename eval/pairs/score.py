import json, re, sys
PRE = sorted(['memper','mempe','meny','meng','mem','men','me','di','ber','ter','peng','pem','pen','pe','ke'], key=len, reverse=True)
SUF = ['kan','nya','an','i']
STOP = {'dan','yang','ke','di','dari','untuk','dengan','atau','sesuai','telah','oleh','surat'}
def stem(w):
    for p in PRE:
        if w.startswith(p) and len(w) - len(p) >= 4: w = w[len(p):]; break
    for s in SUF:
        if w.endswith(s) and len(w) - len(s) >= 4: w = w[:-len(s)]; break
    return w
def toks(t): return {stem(w) for w in re.findall(r'[a-z0-9]+', t.lower()) if w not in STOP}
def sim(a, b):
    A, B = toks(a), toks(b)
    return len(A & B) / max(1, len(A | B))
def cover(a, b):
    A, B = toks(a), toks(b)
    return len(A & B) / max(1, min(len(A), len(B)))
EVENTS = ('start', 'end', 'catch', 'throw')
def f1(tp, np_, ng):
    p = tp / np_ if np_ else 0; r = tp / ng if ng else 0
    return p, r, (2 * p * r / (p + r) if p + r else 0)
def score(pid):
    gold = json.load(open(f'{pid}.gold.json')); out = json.load(open(f'{pid}.out.json')); g = out['graph']
    lanes = {l['id']: l for l in g['lanes']}
    tasks = [n for n in g['nodes'] if n['kind'] in ('task', 'subProcess', 'callActivity')]
    pairs = sorted(((sim(gt[0], n['label']), i, j) for i, gt in enumerate(gold['tasks']) for j, n in enumerate(tasks)), reverse=True)
    m, used_g, used_o = {}, set(), set()
    for s, i, j in pairs:
        if s >= 0.34 and i not in used_g and j not in used_o: m[i] = j; used_g.add(i); used_o.add(j)
    tp = len(m); P, R, F = f1(tp, len(tasks), len(gold['tasks']))
    # Langkah pihak eksternal (pool di luar organisasi) dimodelkan sebagai event/pesan, bukan tugas.
    ext = [n for n in g['nodes'] if n['kind'] in EVENTS]
    msgs = g.get('msgs', [])
    ev_m = {}
    for i, gt in enumerate(gold['tasks']):
        if i in m: continue
        best = max(((cover(gt[0], n['label']), n['id']) for n in ext if n['id'] not in ev_m.values()), default=(0, None))
        if best[0] >= 0.5: ev_m[i] = best[1]
    covered = tp + len(ev_m)
    def lname(n): l = lanes.get(n.get('lane')); return (l or {}).get('name', '') + ' ' + (l or {}).get('role', '')
    lane_ok = sum(1 for i, j in m.items() if sim(gold['tasks'][i][1], lname(tasks[j])) >= 0.5 or gold['tasks'][i][1].lower() in lname(tasks[j]).lower())
    gl = [l['name'] for l in g['lanes']]
    lanes_found = sum(1 for a in gold['lanes'] if any(sim(a, x) >= 0.5 or a.lower() in x.lower() for x in gl))
    # alur: tepi antar-tugas setelah melewati node non-tugas
    ids = {n['id']: n for n in g['nodes']}; out_e = {}
    for e in g['edges']: out_e.setdefault(e['from'], []).append(e['to'])
    task_ids = {n['id'] for n in tasks}
    def nxt(src):
        seen, st, res = set(), list(out_e.get(src, [])), set()
        while st:
            x = st.pop()
            if x in seen: continue
            seen.add(x)
            if x in task_ids: res.add(x)
            else: st += out_e.get(x, [])
        return res
    inv = {tasks[j]['id']: i for i, j in m.items()}
    inv.update({nid: i for i, nid in ev_m.items()})
    task_ids = task_ids | set(ev_m.values())
    oe = {(inv[a], inv[b]) for a in task_ids if a in inv for b in nxt(a) if b in inv}
    ge = {tuple(e) for e in gold['edges']}
    eP, eR, eF = f1(len(oe & ge), len(oe), len(ge))
    xors = [n for n in g['nodes'] if n['kind'] in ('xor', 'or')]
    gw_ok = 0
    for gw in gold['gateways']:
        node_of = lambda i: tasks[m[i]]['id'] if i in m else ev_m.get(i)
        a = node_of(gw['after']); tg = [node_of(t) for t in gw['targets']]
        if a is None or None in tg: continue
        reach = {inv.get(x) for x in nxt(a)}
        if all(t in reach for t in gw['targets']) and any(ids.get(x, {}).get('kind') in ('xor', 'or') for x in out_e.get(a, [])) : gw_ok += 1
    has_sla = any(t[2] for t in gold['tasks'])
    sla_ok = sum(1 for i, j in m.items() if gold['tasks'][i][2] and re.search(r'\b%d\s*menit' % gold['tasks'][i][2], (tasks[j].get('sla') or '')))
    dobj = [n['label'] for n in g['nodes'] if n['kind'] in ('dataObject', 'dataStore')]
    d_ok = sum(1 for d in gold['dataObjects'] if any(sim(d, x) >= 0.5 for x in dobj))
    cP, cR, cF = f1(covered, len(tasks) + len(ev_m), len(gold['tasks']))
    return dict(id=pid, name=gold['name'], sec=out.get('sec'), tasks_out=len(tasks), tasks_gold=len(gold['tasks']), act_P=P, act_R=R, act_F1=F,
                steps_covered=f"{covered}/{len(gold['tasks'])}", step_P=cP, step_R=cR, step_F1=cF, via_event=[gold['tasks'][i][0] for i in ev_m],
                lane_acc=(lane_ok / tp if tp else 0), lanes_found=f"{lanes_found}/{len(gold['lanes'])}", flow_F1=eF, flow_P=eP, flow_R=eR,
                xor_out=len(xors), gw_ok=f"{gw_ok}/{len(gold['gateways'])}", sla_ok=(f"{sla_ok}/{sum(1 for i in m if gold['tasks'][i][2])}" if has_sla else "n/a"), data_ok=(f"{d_ok}/{len(gold['dataObjects'])}" if gold['dataObjects'] else "n/a"),
                lint_err=sum(1 for i in out.get('lint', []) if i.get('severity') == 'error'),
                unmatched_gold=[gold['tasks'][i][0] for i in range(len(gold['tasks'])) if i not in m and i not in ev_m], extra_out=[tasks[j]['label'] for j in range(len(tasks)) if j not in used_o])
if __name__ == '__main__':
    import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
    for pid in sys.argv[1:]:
        r = score(pid)
        print(json.dumps(r, ensure_ascii=False, indent=1))
