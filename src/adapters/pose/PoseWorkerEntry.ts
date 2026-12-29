// Classic-worker entry. Shared MediaPipe adapter preserves actual landmark mapping.
import {MediaPipePoseAdapter,type MediaPipeAdapterOptions} from './MediaPipePoseAdapter';
import type {PoseSample} from '../../core/runtime/HumanRuntime';
export type WorkerRequest={kind:'init';opts:MediaPipeAdapterOptions}|{kind:'frame';id:number;frame:VideoFrame;at:number;width:number;height:number;padded:boolean};
export type WorkerReply={kind:'ready'}|{kind:'init-error';message:string}|{kind:'result';id:number;sample:PoseSample|null;ms:number}|{kind:'error';id:number;message:string};
let adapter:MediaPipePoseAdapter|undefined,last=-Infinity;
const scope=globalThis as unknown as {onmessage:(e:MessageEvent<WorkerRequest>)=>void;postMessage:(v:WorkerReply)=>void};
scope.onmessage=async({data})=>{
  if(data.kind==='init'){
    try{adapter=new MediaPipePoseAdapter({...data.opts,delegate:'CPU'});await adapter.init();scope.postMessage({kind:'ready'});}
    catch(e){adapter?.dispose();scope.postMessage({kind:'init-error',message:String(e)});}
    return;
  }
  const {frame,at,id,width,height,padded}=data;
  try{
    if(!adapter||!Number.isFinite(at)||at<=last||width<=0||height<=0)throw Error('Invalid worker frame');
    last=at;
    const start=performance.now();
    const sample=adapter.detectFrame(frame,at,width,height,padded);
    scope.postMessage({kind:'result',id,sample,ms:performance.now()-start});
  }catch(e){scope.postMessage({kind:'error',id,message:String(e)});}
  finally{frame.close();}
};
