"""Local diagnostic only, no model/landmarks exported.
Train on published train CSVs, evaluate once on published test person.
Only data observable by the current game pose adapter.
"""
import argparse
import numpy as np, csv
from pathlib import Path
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.metrics import classification_report
from collections import Counter
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('source',type=Path,help='Path to the authorized Thai-Boxing-Assistant data folder')
root=parser.parse_args().source
indices=[0,2,5,7,8,11,12,13,14,15,16,23,24,25,26,27,28,29,30,31,32]
names=['nose','left_eye','right_eye','left_ear','right_ear','left_shoulder','right_shoulder','left_elbow','right_elbow','left_wrist','right_wrist','left_hip','right_hip','left_knee','right_knee','left_ankle','right_ankle','left_heel','right_heel','left_foot','right_foot']
lookup={n:i for i,n in enumerate(names)}
mapping={0:0,1:5,2:6,3:5,4:6,5:3,6:3,7:4,8:4,9:5,10:6,11:5,12:6,13:5,14:6,15:5,16:6,17:1,18:1,19:2,20:2}
labels=['none','punch_left','punch_right','hook_left','hook_right','kick_left','kick_right']
def load_csv(path):
 with path.open() as f:
  rows=list(csv.DictReader(f))
 p=np.array([[[float(r[f'{i}_{k}']) for k in ('x','y','z','visibility')] for i in indices] for r in rows])
 return p,np.array([mapping[int(r['label'])] for r in rows])
def features(p,profile):
 # All x/z measured in image-width units; map y to same units.
 p=p.copy();p[:,:,1]/=(16/9)
 shoulder=(p[:,5,:3]+p[:,6,:3])/2
 # Smooth shoulder measurement causally over 150ms; torso-length for full,
 # nose-shoulder distance and 3D shoulder width for upper.
 s=np.linalg.norm(p[:,5,:3]-p[:,6,:3],axis=1)
 if profile=='full':
  hip=(p[:,11,:3]+p[:,12,:3])/2
  s=np.maximum(s*.65,np.linalg.norm((hip-shoulder)[:,:2],axis=1)*.85)
 else:
  s=np.maximum(s*.65,np.linalg.norm((p[:,0,:3]-shoulder)[:,:2],axis=1)*1.8)
 s=np.maximum(.035,np.array([np.median(s[max(0,i-4):i+1]) for i in range(len(s))]))
 xyz=(p[:,:,:3]-shoulder[:,None,:])/s[:,None,None]
 vis=p[:,:,3]
 n=21 if profile=='full' else 11
 xyz=np.clip(xyz,-8,8);x=[xyz[:,:n,:].reshape(len(p),-1),vis[:,:n]]
 def lag(a,l):return np.concatenate([np.repeat(a[:1],l,axis=0),a[:-l]],axis=0)
 # Relative limb angles and lengths plus short and longer temporal deltas.
 angle=[]
 for a,b,c in [(5,7,9),(6,8,10),(11,13,15),(12,14,16)][:4 if profile=='full' else 2]:
  u=xyz[:,a]-xyz[:,b];v=xyz[:,c]-xyz[:,b]
  cos=(u*v).sum(axis=1)/np.maximum(1e-4,np.linalg.norm(u,axis=1)*np.linalg.norm(v,axis=1))
  angle.append(np.clip(cos,-1,1))
 angle=np.stack(angle,axis=1);x.append(angle)
 for l in (2,4,8):
  x.append(np.clip(xyz[:,:n,:]-lag(xyz[:,:n,:],l),-5,5).reshape(len(p),-1));x.append(angle-lag(angle,l))
 return np.nan_to_num(np.concatenate(x,axis=1),nan=0,posinf=0,neginf=0).astype(np.float32)
def data(folder,profile):
 f=[];y=[]
 for p in sorted(folder.glob('*.csv')):
  a,b=load_csv(p)
  if profile=='upper': b=np.where(b>=5,0,b)
  f.append(features(a,profile));y.append(b)
 return np.concatenate(f),np.concatenate(y)
for mode in ['full','upper']:
 train,y=data(root/'train',mode);test,t=data(root/'test',mode)
 print(mode,train.shape,test.shape,Counter(y),flush=True)
 model=ExtraTreesClassifier(n_estimators=96,max_depth=15,min_samples_leaf=4,class_weight='balanced',random_state=171,n_jobs=2,max_features='sqrt')
 model.fit(train,y)
 pred=model.predict(test)
 classes=range(7 if mode=='full' else 5)
 print(classification_report(t,pred,labels=list(classes),target_names=labels[:len(classes)],zero_division=0,digits=3),flush=True)
 # No model shipped; this is only a frame-level held-person baseline.
