import { FilesetResolver } from '@mediapipe/tasks-vision';
import simdLoader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import simdBinary from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import standardLoader from '@mediapipe/tasks-vision/vision_wasm_nosimd_internal.js?url';
import standardBinary from '@mediapipe/tasks-vision/vision_wasm_nosimd_internal.wasm?url';

export async function resolveVisionFiles(wasmBase?: string) {
  if (wasmBase) return FilesetResolver.forVisionTasks(wasmBase);
  const simd = await FilesetResolver.isSimdSupported();
  return {
    wasmLoaderPath: simd ? simdLoader : standardLoader,
    wasmBinaryPath: simd ? simdBinary : standardBinary
  };
}
