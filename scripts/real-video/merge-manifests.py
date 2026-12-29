"""Merge local independently annotated replay manifests without participant leakage."""
import argparse
import json
from pathlib import Path

def merge(paths):
    cases=[];keys=set();groups={};recordings={}
    for path in paths:
        data=json.loads(path.read_text(encoding='utf-8'))
        for case in data['cases']:
            group,split=case['group'],case['split']
            if not isinstance(group,str) or not group or split not in ('development','validation'):
                raise ValueError(f'Invalid participant split: {path}')
            if group in groups and groups[group]!=split:
                raise ValueError(f'Participant appears in both splits: {group}')
            groups[group]=split
            recording=case.get('recording_id')
            if recording is not None:
                if not isinstance(recording,str) or not recording:raise ValueError('Invalid recording ID')
                if recording in recordings:raise ValueError(f'Duplicate recording content: {recording}')
                recordings[recording]=(group,split)
            key=(case['trace'],case['profile'],case.get('scope','all'))
            if key in keys:raise ValueError(f'Duplicate trace/profile/scope: {key}')
            keys.add(key);cases.append(case)
    if not cases:raise ValueError('No reviewed events or negative cases')
    return {'description':'Merged manually reviewed manifests. Group identifies a person, not a clip or camera view.',
            'cases':cases}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('output',type=Path)
    p.add_argument('inputs',nargs='+',type=Path)
    a=p.parse_args()
    result=merge(a.inputs)
    with a.output.open('x',encoding='utf-8') as f:json.dump(result,f,indent=2,ensure_ascii=False)
    print(f"Merged {len(result['cases'])} cases")
if __name__=='__main__':main()
