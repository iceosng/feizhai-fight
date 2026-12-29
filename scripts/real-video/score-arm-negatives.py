"""Compare arm-only false strikes in reviewed leg/guard movement windows.
A deliberate kick or knee is allowed. Missing readiness is reported, not
counted as success; these partial windows are NOT release accuracy."""
import argparse,json
from pathlib import Path

ARM_FAMILIES={'punch','uppercut','hook','slash','stab'}
def evaluate(manifest,source_manifest,base,candidate):
    provenance={c['trace']:c for c in source_manifest['clips']}
    rows=[]
    for c in manifest['cases']:
        name=c['trace']
        if Path(name).name!=name or name not in provenance:raise ValueError('unverified trace '+name)
        families=set(c['forbidden_attack_families'])
        if not families or not families<=ARM_FAMILIES:raise ValueError('invalid arm families')
        profile=c['profile']
        if profile not in ('full','upper'):raise ValueError('invalid profile')
        p=provenance[name]
        pair=[json.loads((folder/(name+'.classified.json')).read_text()) for folder in (base,candidate)]
        for d in pair:
            for k in ('source_sha256','model_sha256','frame_timing'):
                if not p.get(k) or d.get(k)!=p[k]:raise ValueError(name+' mismatched '+k)
            if d['frame_timing']!='source-pts' or d.get('sampled_observations'):raise ValueError(name+' not native PTS')
        a,b=[d['records'] for d in pair]
        if not a or [r['t'] for r in a]!=[r['t'] for r in b]:raise ValueError(name+' timeline mismatch')
        if not c['windows'] or any(lo<0 or hi<lo or hi>a[-1]['t']+100 for lo,hi in c['windows']):
            raise ValueError(name+' invalid reviewed window')
        row={'trace':name,'group':c['group'],'profile':profile}
        for label,records in zip(('base','candidate'),(a,b)):
            rs=[r for r in records if any(lo<=r['t']<=hi for lo,hi in c['windows'])]
            attacks=[(r['t'],e['name']) for r in rs for e in r[profile]['events']
                     if e['type']=='attack' and e['name'].split('_')[0] in families]
            ready=sum(bool(r[profile]['ready'] and r[profile]['visible']) for r in rs)
            row[label]={'frames':len(rs),'ready':ready,'false_arm_attacks':attacks,
                        'ready_attack_free':bool(rs and ready>=.95*len(rs) and not attacks)}
        rows.append(row)
    return {'note':'Partial arm-negative windows only; same athlete/ROI is not independent, not precision/recall/F1.',
            'cases':rows,'totals':{label:{'frames':sum(r[label]['frames'] for r in rows),
            'ready':sum(r[label]['ready'] for r in rows),'false_arm_attacks':sum(len(r[label]['false_arm_attacks']) for r in rows),
            'ready_attack_free':sum(r[label]['ready_attack_free'] for r in rows)} for label in ('base','candidate')}}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for n in ('manifest','source_manifest','baseline','candidate'):p.add_argument(n,type=Path)
    a=p.parse_args()
    print(json.dumps(evaluate(json.loads(a.manifest.read_text()),json.loads(a.source_manifest.read_text()),a.baseline,a.candidate),ensure_ascii=False,indent=2))
