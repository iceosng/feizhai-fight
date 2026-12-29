"""Score manually timestamp-labelled event replays, never frame-level agreement.
Manifest: {"cases":[{"trace":"file-original-lite.json", "group":"person/session",
"split":"development"|"validation", "profile":"full"|"upper",
"events":[{"name":"punch_left","start_ms":700,"end_ms":1000}]}]}.
Only validation cases with disjoint groups count toward the release target.
"""
import argparse,json,collections
from pathlib import Path

def name_of(event):
    return 'dodge_'+str(event.get('direction')) if event['name']=='dodge' else event['name']

def score(expected,actual,tolerance):
    # Maximum one-to-one matching by exact action and label window. A duplicate
    # trigger is a false positive; a wrong hand/type is FP plus FN.
    edges=[[i for i,a in enumerate(actual) if a['name']==e['name'] and
            e['start_ms']-tolerance<=a['t']<=e['end_ms']+tolerance] for e in expected]
    paired={}
    def augment(k,seen):
        for i in edges[k]:
            if i in seen:continue
            seen.add(i)
            if i not in paired or augment(paired[i],seen):
                paired[i]=k;return True
        return False
    for k in range(len(expected)):augment(k,set())
    correct=set(paired.values())
    counts=collections.defaultdict(lambda:[0,0,0])
    for k,e in enumerate(expected):counts[e['name']][0 if k in correct else 2]+=1
    for i,a in enumerate(actual):
        if i not in paired:counts[a['name']][1]+=1
    return counts,len(paired),len(actual)-len(paired),len(expected)-len(paired)

def metrics(tp,fp,fn):
    return {'tp':tp,'fp':fp,'fn':fn,'precision':tp/(tp+fp) if tp+fp else None,
            'recall':tp/(tp+fn) if tp+fn else None,
            'f1':2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else None}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('manifest',type=Path)
    p.add_argument('results',type=Path)
    p.add_argument('--baseline',action='store_true')
    p.add_argument('--tolerance-ms',type=int,default=100)
    args=p.parse_args()
    if args.tolerance_ms<0:raise ValueError('negative tolerance')
    cases=json.loads(args.manifest.read_text(encoding='utf-8'))['cases']
    if not cases:raise ValueError('empty manifest')
    development={c['group'] for c in cases if c['split']=='development'}
    validation={c['group'] for c in cases if c['split']=='validation'}
    if development&validation:raise ValueError('group leakage between development and validation')
    suffix='.baseline.json' if args.baseline else '.classified.json'
    totals=collections.defaultdict(lambda:{'counts':collections.defaultdict(lambda:[0,0,0]),'strict':0,'cases':0,'negative':0,'negative_correct':0,'groups':set()})
    details=[]
    for c in cases:
        if c['profile'] not in ('full','upper') or c['split'] not in ('development','validation'):raise ValueError('invalid case')
        if Path(c['trace']).name!=c['trace']:raise ValueError('trace must be a filename')
        trace=json.loads((args.results/(c['trace']+suffix)).read_text(encoding='utf-8'))
        if not trace['records']:raise ValueError('empty trace')
        expected=c['events']
        for e in expected:
            if not 0<=e['start_ms']<=e['end_ms']<=trace['records'][-1]['t']+100:raise ValueError('bad expected event interval')
        actual=[{'name':name_of(e),'t':r['t']} for r in trace['records'] for e in r[c['profile']]['events']]
        # "attack-only" cohorts explicitly omit defense events; they cannot be
        # used as complete-game release evidence.
        scope=c.get('scope','all')
        if scope=='attack-only':
            actual=[{'name':name_of(e),'t':r['t']} for r in trace['records'] for e in r[c['profile']]['events'] if e['type']=='attack']
        elif scope!='all':raise ValueError('invalid scope')
        counts,tp,fp,fn=score(expected,actual,args.tolerance_ms)
        key=(c['split'],c['profile'],scope);v=totals[key]
        v['cases']+=1;v['strict']+=int(fp==0 and fn==0);v['groups'].add(c['group'])
        if not expected:v['negative']+=1;v['negative_correct']+=int(fp==0)
        for n,values in counts.items():
            for i in range(3):v['counts'][n][i]+=values[i]
        details.append({'trace':c['trace'],'profile':c['profile'],'split':c['split'],'tp':tp,'fp':fp,'fn':fn})
    report=[]
    for (split,profile,scope),v in sorted(totals.items()):
        per={k:metrics(*x) for k,x in sorted(v['counts'].items())}
        micro=metrics(*(sum(x[i] for x in v['counts'].values()) for i in range(3)))
        macro=[x['f1'] for x in per.values() if x['f1'] is not None]
        report.append({'split':split,'profile':profile,'scope':scope,'groups':len(v['groups']),
            'clips':v['cases'],'strict_clip_rate':v['strict']/v['cases'],
            'negative_clips':v['negative'],'negative_pass_rate':v['negative_correct']/v['negative'] if v['negative'] else None,
            'macro_f1':sum(macro)/len(macro) if macro else None,'micro':micro,'by_action':per})
    print(json.dumps({'cohorts':report,'cases':details,'note':'A 95% release decision requires disjoint validation subjects and all required action labels, not development/attack-only cohorts.'},indent=2,ensure_ascii=False))
if __name__=='__main__':main()
