import json, sys, xml.etree.ElementTree as ET
src, dst, name = sys.argv[1], sys.argv[2], sys.argv[3]
root = ET.parse(src).getroot()
L = lambda t: t.split('}')[-1]
nodes, lane_of, flows, dobj = {}, {}, [], []
TASK = ('task','userTask','manualTask','serviceTask','sendTask','receiveTask','scriptTask','businessRuleTask','subProcess','callActivity')
for el in root.iter():
    t = L(el.tag)
    if t in TASK or t.endswith('Gateway') or t.endswith('Event'): nodes[el.get('id')] = (t, (el.get('name') or '').strip())
    if t == 'lane':
        for ref in el:
            if L(ref.tag) == 'flowNodeRef': lane_of[ref.text.strip()] = el.get('name')
    if t == 'sequenceFlow': flows.append((el.get('sourceRef'), el.get('targetRef')))
    if t in ('dataObjectReference','dataStoreReference') and el.get('name'): dobj.append(el.get('name').strip())
tasks = [k for k, (t, n) in nodes.items() if t in TASK]
idx = {k: i for i, k in enumerate(tasks)}
out = {}
for a, b in flows: out.setdefault(a, []).append(b)
def nxt(s):
    seen, st, res = set(), list(out.get(s, [])), set()
    while st:
        x = st.pop()
        if x in seen: continue
        seen.add(x)
        if x in idx: res.add(x)
        else: st += out.get(x, [])
    return res
edges = sorted({(idx[a], idx[b]) for a in tasks for b in nxt(a)})
gws = []
for k, (t, n) in nodes.items():
    if t == 'exclusiveGateway' and len(out.get(k, [])) > 1:
        preds = [a for a in tasks if k in out.get(a, [])]
        targets = sorted({idx[x] for b in out[k] for x in ([b] if b in idx else nxt(b))})
        for p in preds: gws.append({'after': idx[p], 'type': 'xor', 'targets': targets})
gold = {'name': name, 'source': 'Friedrich et al. 2011 via Sànchez-Ferreres alignment benchmark (GPL-3.0)', 'lanes': sorted(set(lane_of.values())),
        'tasks': [[nodes[k][1], lane_of.get(k, ''), 0] for k in tasks], 'edges': [list(e) for e in edges], 'gateways': gws, 'dataObjects': dobj}
json.dump(gold, open(dst, 'w'), ensure_ascii=False, indent=1)
print(name, '·', len(gold['tasks']), 'tugas ·', gold['lanes'], '·', len(edges), 'alur ·', len(gws), 'gateway')
