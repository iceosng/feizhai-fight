import PoseWorker from './PoseWorkerEntry?worker';
import moduleLoader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import moduleBinary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import type {WorkerReply,WorkerRequest} from './PoseWorkerEntry';
export async function openPoseWorker(modelPath:string):Promise<Worker>{
  if(typeof Worker==='undefined'||typeof VideoFrame==='undefined'||typeof OffscreenCanvas==='undefined')
    throw Error('Worker camera unavailable');
  // Vite serves a module worker and the vendor's module-specific loader
  // explicitly sets globalThis.ModuleFactory. The classic loader cannot
  // be imported as a module.
  const fileset={wasmLoaderPath:new URL(moduleLoader,location.href).href,wasmBinaryPath:new URL(moduleBinary,location.href).href};
  const worker=new PoseWorker();
  try {
    await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Pose worker initialization timeout')),12000);
      const finish=(error?:Error)=>{clearTimeout(timer);worker.onmessage=null;worker.onerror=null;error?reject(error):resolve();};
      worker.onerror=e=>finish(Error(e.message||'Worker initialization failed'));
      worker.onmessage=(e:MessageEvent<WorkerReply>)=>{
        if(e.data.kind==='ready')finish();
        else if(e.data.kind==='init-error')finish(Error(e.data.message));
      };
      const init:WorkerRequest={kind:'init',opts:{delegate:'CPU',modelPath:new URL(modelPath,location.href).href,fileset}};
      worker.postMessage(init);
    });
    return worker;
  }catch(e){worker.terminate();throw e;}
}
