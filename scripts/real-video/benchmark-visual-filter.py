"""Diagnostic comparison of the current visual-style adaptive low-pass and a
causal One-Euro-style candidate on authorized recorded landmarks.

Not the full retargeter, not measured physical accuracy. Both filters see
identical samples and reset on missing/old frames. Shoulder-based scale is
used consistently as a proxy for the avatar torso. Guard smoothness is path
variation, not ground-truth jitter, and fast-motion error is lag relative to
the noisy observations, not true physical accuracy. Never change the game
recognizer's input based on this standalone experiment.
"""
import argparse
import json
import math
from pathlib import Path
import numpy as np

def smoothstep(x, lo, hi):
    t=max(0.,min(1.,(x-lo)/(hi-lo)))
    return t*t*(3-2*t)

def sample_points(frame, aspect, side):
    j=frame.get('joints')
    if not j:return None
    try:
        a,b,w=[j[n] for n in ('left_shoulder','right_shoulder',side+'_wrist')]
        if min(a['confidence'],b['confidence'],w['confidence'])<.48:return None
        xyz=lambda q:np.array([-q['raw']['x']*aspect,-q['raw']['y'],-q['raw']['z']*aspect])
        x=xyz(w);span=max(.12,np.linalg.norm(xyz(a)-xyz(b)))
        if not np.isfinite(x).all():return None
        return x,span,float(w['confidence'])
    except (KeyError,TypeError,ValueError):return None

def evaluate(data, side, mode):
    out=[];last=None;raw_last=None;last_t=None;der=np.zeros(3);scale=None
    aspect=max(.55,min(2.25,data['width']/data['height']))
    for f in data['frames']:
        t=f['t'];sample=sample_points(f,aspect,side)
        if sample is None:continue
        raw,span,conf=sample
        if last_t is not None and t<=last_t:continue
        if f.get('interrupted') or last_t is None or t-last_t>140:
            last=raw.copy();raw_last=raw.copy();der[:]=0;scale=span
        else:
            dt=max(8,min(85,t-last_t))/1000.
            scale=span if scale is None else .9*scale+.1*max(scale*.83,min(scale*1.17,span))
            rel=smoothstep(conf,.48,.90);confidence_gain=1+2*(1-rel)
            if mode=='current':
                speed=np.linalg.norm(raw-last)/scale/dt
                fast=smoothstep(speed,1.4,5.8)
                tau=(44+(16-44)*fast)*confidence_gain/1000.
                alpha=np.array([1-math.exp(-dt/tau)]*2+[1-math.exp(-dt/(tau+.014*(1-fast)))])
            else:
                # One Euro: filter actual sample derivative before adapting
                # the cutoff; cap its contribution to limit outlier speed.
                dr=(raw-raw_last)/dt/scale
                ad=1-math.exp(-2*math.pi*2.5*dt)
                der+=ad*(dr-der);speed=min(10.,np.linalg.norm(der))
                base,beta=mode
                cutoff=min(10.,base+beta*speed)/confidence_gain
                tau=1/(2*math.pi*cutoff)
                alpha=np.array([1-math.exp(-dt/tau)]*2+[1-math.exp(-dt/(tau+.010/(1+speed)))])
            last+=alpha*(raw-last);raw_last=raw.copy()
        last_t=t;out.append((t,raw.copy(),last.copy(),scale))
    return out

def metrics(rows,windows):
    raw_acc=[];filtered_acc=[];fast_residual=[];fast_peak_raw=0;fast_peak_filtered=0
    def chosen(t):return any(a<=t<=b for a,b in windows)
    for i in range(1,len(rows)):
        t,x,y,scale=rows[i];t0,x0,y0,_=rows[i-1]
        dt=(t-t0)/1000.
        if not .012<=dt<=.1 or not chosen(t):continue
        rv=(x-x0)/scale/dt;fv=(y-y0)/scale/dt
        # sample variation at valid timestamps relative to shoulder scale
        if i>=2:
            t1,x1,y1,_=rows[i-2];dt0=(t0-t1)/1000.
            if .012<=dt0<=.1 and chosen(t0):
                raw_acc.append(float(np.linalg.norm(rv-(x0-x1)/scale/dt0)))
                filtered_acc.append(float(np.linalg.norm(fv-(y0-y1)/scale/dt0)))
        if np.linalg.norm(rv)>2.5:
            fast_residual.append(float(np.linalg.norm(x-y)/scale))
            fast_peak_raw=max(fast_peak_raw,float(np.linalg.norm(rv)))
            fast_peak_filtered=max(fast_peak_filtered,float(np.linalg.norm(fv)))
    return {'raw_variation':raw_acc,'filtered_variation':filtered_acc,'fast_residual':fast_residual,
        'fast_peak_raw':fast_peak_raw,'fast_peak_filtered':fast_peak_filtered}

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('fixtures',type=Path);p.add_argument('--manifest',type=Path,default=Path(__file__).parent/'keyboard-warrior-fixture-manifest.json');a=p.parse_args()
    label=json.loads(a.manifest.read_text())['cases']
    cases=[c for c in label if c['profile']=='upper']
    modes=['current',(2.6,.75),(3.2,1.05),(3.6,1.35)]
    for mode in modes:
        guard=[];fast=[];peak=[]
        for c in cases:
            d=json.loads((a.fixtures/c['trace']).read_text())
            for side in ('left','right'):
                events=[v for v in c['events'] if v['name'].endswith(side)]
                if events:windows=[(v['start_ms'],v['end_ms']) for v in events]
                elif not c['events']:windows=[(0,d['frames'][-1]['t'])]
                else:continue
                result=metrics(evaluate(d,side,mode),windows)
                if not c['events']:guard+=result['filtered_variation']
                else:
                    fast+=result['fast_residual']
                    if result['fast_peak_raw']>0:peak.append(result['fast_peak_filtered']/result['fast_peak_raw'])
        print(json.dumps({'mode':mode,'guard_variation_mean':round(float(np.mean(guard)),4),
              'fast_residual_mean':round(float(np.mean(fast)),4),'fast_peak_ratio_mean':round(float(np.mean(peak)),4),
              'guard_samples':len(guard),'fast_samples':len(fast)}))
if __name__=='__main__':main()
