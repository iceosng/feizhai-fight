"""Score manually timestamp-labelled event replays, never frame-level agreement.
Manifest: {"cases":[{"trace":"file-original-lite.json", "group":"person/session",
"split":"development"|"validation", "profile":"full"|"upper",
"events":[{"name":"punch_left","start_ms":700,"end_ms":1000}]}]}.
Only validation cases with disjoint groups count toward the release target.
"""
import argparse,json,collections,re
from video_timing import cadence_summary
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

UPPER_ACTIONS=('punch_left','punch_right','hook_left','hook_right','uppercut_left','uppercut_right','slash_left','slash_right','stab','block','dodge_left','dodge_right','dodge_down')
FULL_ACTIONS=UPPER_ACTIONS+('kick_left','kick_right','knee_left','knee_right','jump')

def raw_video_evidence(trace):
    """Reject sampled, legacy, stale, or unbound replay metadata for release.
    A hash binds the exact input clip; it is not proof of participant identity.
    """
    records=trace.get('records',[])
    hashes=all(isinstance(trace.get(k),str) and re.fullmatch(r'[0-9a-f]{64}',trace[k])
               for k in ('source_sha256','model_sha256'))
    if not hashes or trace.get('variant') not in ('original','upper-crop') or trace.get('sampled_observations'):
        return False
    if trace.get('frame_timing')!='source-pts' or len(records)<2:
        return False
    ts=[r.get('t') for r in records]
    if not all(type(t) is int and t>=0 for t in ts) or ts[0]!=0 or any(b<=a for a,b in zip(ts,ts[1:])):
        return False
    return all(trace.get(k)==v for k,v in cadence_summary(ts,'source-pts').items())


def release_lineage_evidence(case, trace):
    """Require explicitly reviewed participant and original recording lineage.
    A manifest assertion is a review record, not automatic identity detection.
    A cropped or trimmed child needs the verified parent hash from extraction;
    an original whole recording can bind directly to its source hash.
    """
    parent=case.get('source_recording_sha256')
    subject=case.get('participant_id')
    window=case.get('source_window_ms')
    if not isinstance(parent,str) or not re.fullmatch(r'[0-9a-f]{64}',parent):
        return False
    if not isinstance(subject,str) or not subject.strip() or subject!=case.get('group'):
        return False
    if case.get('subject_reviewed') is not True or case.get('labels_reviewed') is not True:
        return False
    if not isinstance(window,list) or len(window)!=2 or any(type(x) is not int for x in window):
        return False
    if not trace.get('records') or window[0]<0 or window[1]<=window[0]:
        return False
    if parent!=trace.get('source_sha256') and parent!=trace.get('source_parent_sha256'):
        return False
    last=trace['records'][-1].get('t')
    return type(last) is int and 0<last<=window[1]-window[0]+1


def validate_independence(cases, traces):
    """Disallow duplicate validation counting across models, crops, or aliases.
    Development comparisons of the same clip are deliberately supported.
    """
    seen=set();source_groups={};parent_groups={};parent_splits={};parent_windows=collections.defaultdict(list);subject_splits={};dev_hashes={t.get('source_sha256') for c,t in zip(cases,traces) if c['split']=='development'}
    for c,t in zip(cases,traces):
        subject=c.get('participant_id',c['group'])
        parent=c.get('source_recording_sha256') or t.get('source_parent_sha256') or t.get('source_sha256')
        if subject in subject_splits and subject_splits[subject]!=c['split']:
            raise ValueError('Recorded participant leakage between development and validation: '+str(subject))
        subject_splits[subject]=c['split']
        if parent:
            if parent in parent_splits and parent_splits[parent]!=c['split']:
                raise ValueError('Original recording leakage between development and validation: '+c['trace'])
            parent_splits[parent]=c['split']
            if c['split']=='validation':
                if parent in parent_groups and parent_groups[parent]!=subject:
                    raise ValueError('One original recording assigned to different validation participants: '+c['trace'])
                parent_groups[parent]=subject
                w=c.get('source_window_ms')
                if isinstance(w,list) and len(w)==2 and all(type(x) is int for x in w):
                    key=(c['profile'],parent)
                    if any(w[0]<b and a<w[1] for a,b in parent_windows[key]):
                        raise ValueError('Overlapping validation windows from one original recording: '+c['trace'])
                    parent_windows[key].append(tuple(w))
        if c['split']!='validation':continue
        source=t.get('source_sha256') or c['trace']
        key=(c['profile'],source)
        if source in source_groups and source_groups[source]!=c['group']:
            raise ValueError('Same validation source assigned to different people: '+c['trace'])
        source_groups[source]=c['group']
        if key in seen:raise ValueError('Duplicate validation source in '+c['profile']+': '+c['trace'])
        if t.get('source_sha256') and t['source_sha256'] in dev_hashes:
            raise ValueError('Exact source clip leakage between development and validation: '+c['trace'])
        seen.add(key)


def release_gate(report):
    # Event-level gate, not device/latency or continuous footwork certification.
    result={}
    for profile,actions in (('upper',UPPER_ACTIONS),('full',FULL_ACTIONS)):
        row=next((r for r in report if r['split']=='validation' and r['profile']==profile and r['scope']=='all'),None)
        issues=[]
        if row is None:issues.append('No disjoint all-event validation cohort')
        else:
            if row['groups']<5:issues.append('Fewer than 5 validation participants')
            if row['negative_clips']<20 or (row.get('negative_ready_pass_rate') or 0)<.95:issues.append('Need >=20 negative clips and >=95% negative pass')
            if row.get('negative_participants',0)<20 or (row.get('negative_participant_pass_rate') or 0)<.95:
                issues.append('Need >=20 distinct negative participants and >=95% participant-level ready/no-error pass')
            if row.get('raw_video_clips',0)!=row['clips']:issues.append('Landmark-only traces are not raw-video inference')
            if row.get('verified_pts_clips',0)!=row['clips']:issues.append('Every release clip requires source hash, model hash and verified source-PTS timing')
            if row.get('verified_lineage_clips',0)!=row['clips']:issues.append('Every release clip requires reviewed subject, original recording lineage and reviewed labels')
            if len(row.get('model_hashes',[]))!=1:issues.append('Every release profile must use one fixed pose model hash')
            for action in actions:
                m=row['by_action'].get(action)
                if not m or m['tp']+m['fn']<100:issues.append(action+': fewer than 100 ground-truth events')
                elif m.get('groups_with_expected',0)<5:issues.append(action+': fewer than 5 participants with that action')
                elif any((m[k] or 0)<.95 for k in ('precision','recall','f1')):issues.append(action+': precision/recall/F1 below 95%')
            if any((row['micro'][k] or 0)<.95 for k in ('precision','recall','f1')) or (row['macro_f1'] or 0)<.95:issues.append('Aggregate event metrics below 95%')
        result[profile]={'passed':not issues,'issues':issues}
    return {'event_gate_passed':all(r['passed'] for r in result.values()),'profiles':result,
            'separate_checks_required':['continuous walking','actual Windows/webcam latency and usability']}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('manifest',type=Path)
    p.add_argument('results',type=Path)
    p.add_argument('--release-gate',action='store_true',help='exit 2 unless both raw-video event gates pass')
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
    totals=collections.defaultdict(lambda:{'counts':collections.defaultdict(lambda:[0,0,0]),'strict':0,'cases':0,'negative':0,'negative_correct':0,'groups':set(),'raw_video_clips':0,'verified_pts_clips':0,'verified_lineage_clips':0,'model_hashes':set(),'negative_ready_correct':0,'negative_low_quality':0,'negative_participants':{},'action_groups':collections.defaultdict(set)})
    details=[]
    traces=[]
    for c in cases:
        if c['profile'] not in ('full','upper') or c['split'] not in ('development','validation'):raise ValueError('invalid case')
        if Path(c['trace']).name!=c['trace']:raise ValueError('trace must be a filename')
        trace=json.loads((args.results/(c['trace']+suffix)).read_text(encoding='utf-8'))
        if not trace['records']:raise ValueError('empty trace')
        traces.append(trace)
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
        v['raw_video_clips']+=int(bool(trace.get('model_sha256')) and trace.get('variant') in ('original','upper-crop'))
        verified=raw_video_evidence(trace)
        v['verified_pts_clips']+=int(verified)
        if verified:v['model_hashes'].add(trace['model_sha256'])
        v['verified_lineage_clips']+=int(verified and release_lineage_evidence(c,trace))
        v['cases']+=1;v['strict']+=int(fp==0 and fn==0);v['groups'].add(c['group'])
        if not expected:
            v['negative']+=1;v['negative_correct']+=int(fp==0)
            usable=sum(bool(r[c['profile']].get('visible') and r[c['profile']].get('ready')) for r in trace['records'])
            ready_correct=usable/len(trace['records'])>=.5 and fp==0
            if usable/len(trace['records'])<.5:v['negative_low_quality']+=1
            elif fp==0:v['negative_ready_correct']+=1
            # All negative intervals from the same participant must pass. A
            # hundred easy clips cannot dilute one participant's failure or
            # substitute for independent people. Mode-specific tally.
            participant=c.get('participant_id',c['group'])
            v['negative_participants'][participant]=v['negative_participants'].get(participant,True) and ready_correct
        for label in expected:v['action_groups'][label['name']].add(c['group'])
        for n,values in counts.items():
            for i in range(3):v['counts'][n][i]+=values[i]
        details.append({'trace':c['trace'],'profile':c['profile'],'split':c['split'],'tp':tp,'fp':fp,'fn':fn})
    validate_independence(cases,traces)
    report=[]
    for (split,profile,scope),v in sorted(totals.items()):
        per={k:{**metrics(*x),'groups_with_expected':len(v['action_groups'][k])} for k,x in sorted(v['counts'].items())}
        micro=metrics(*(sum(x[i] for x in v['counts'].values()) for i in range(3)))
        macro=[x['f1'] for x in per.values() if x['f1'] is not None]
        report.append({'split':split,'profile':profile,'scope':scope,'groups':len(v['groups']),
            'clips':v['cases'],'raw_video_clips':v['raw_video_clips'],'verified_pts_clips':v['verified_pts_clips'],'verified_lineage_clips':v['verified_lineage_clips'],'model_hashes':sorted(v['model_hashes']),'strict_clip_rate':v['strict']/v['cases'],
            'negative_clips':v['negative'],'negative_pass_rate':v['negative_correct']/v['negative'] if v['negative'] else None,
            'negative_ready_pass_rate':v['negative_ready_correct']/v['negative'] if v['negative'] else None,'negative_low_quality':v['negative_low_quality'],
            'negative_participants':len(v['negative_participants']),
            'negative_participants_passed':sum(v['negative_participants'].values()),
            'negative_participant_pass_rate':sum(v['negative_participants'].values())/len(v['negative_participants']) if v['negative_participants'] else None,
            'macro_f1':sum(macro)/len(macro) if macro else None,'micro':micro,'by_action':per})
    gate=release_gate(report)
    if args.tolerance_ms!=0:
        gate['event_gate_passed']=False
        gate['scoring_issue']='Formal event gate requires --tolerance-ms 0; manual windows already encode tolerance.'
    print(json.dumps({'cohorts':report,'cases':details,'release_gate':gate,'note':'A 95% release decision requires disjoint validation subjects and all required action labels, not development/attack-only cohorts.'},indent=2,ensure_ascii=False))
    if args.release_gate and (args.tolerance_ms!=0 or not gate['event_gate_passed']):raise SystemExit(2)
if __name__=='__main__':main()
