import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BoxerAvatar } from './BoxerModel';

type Parts={head:T.Object3D; outfit:T.Object3D};
const templates=new Map<BoxerAvatar,Parts>();
let prepared:Promise<number>|undefined;

/** Optional local game meshes; old rigs and art stay available if a file won't load. */
export function prepareBlenderHeroes():Promise<number>{
  if(!prepared){
    const loader=new GLTFLoader();
    prepared=Promise.allSettled(([
      ['original','blender-azhai.glb'],['xiaoman','blender-xiaoman.glb']
    ] as const).map(async([avatar,file])=>{
      const data=await loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}`);
      const head=data.scene.getObjectByName('HEAD');
      const outfit=data.scene.getObjectByName('OUTFIT');
      if(!head||!outfit)throw new Error(file+' is missing HEAD or OUTFIT');
      templates.set(avatar,{head,outfit});
    })).then(()=>templates.size);
  }
  return prepared;
}
function clonePart(source:T.Object3D):T.Object3D{
  const part=source.clone(true);
  // Each actor can be disposed independently (e.g. a replay of the mirror boss).
  const mats=new Map<T.Material,T.Material>();
  const material=(orig:T.Material)=>{
    let m=mats.get(orig);
    if(!m){m=orig.clone();mats.set(orig,m);}
    return m;
  };
  part.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    o.geometry=o.geometry.clone();
    o.material=Array.isArray(o.material)?o.material.map(material):material(o.material);
  });
  return part;
}
export function cloneBlenderHero(avatar:BoxerAvatar):Parts|undefined{
  const source=templates.get(avatar);
  if(!source)return;
  return {head:clonePart(source.head),outfit:clonePart(source.outfit)};
}
export function discardBlenderHero(parts:Parts):void{
  const mats=new Set<T.Material>();
  for(const part of [parts.head,parts.outfit]){
    part.removeFromParent();
    part.traverse(o=>{
      if(!(o instanceof T.Mesh))return;
      o.geometry.dispose();
      for(const m of Array.isArray(o.material)?o.material:[o.material])mats.add(m);
    });
  }
  for(const m of mats)m.dispose();
}
