// Prefer CPU only for explicitly identified software WebGL. Hardware and
// privacy-masked/unknown renderers keep the GPU-first policy.
export function poseDelegateForRenderer(renderer:unknown):'GPU'|'CPU' {
  return typeof renderer==='string'&&/swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render driver|swrast/i.test(renderer)?'CPU':'GPU';
}
export function defaultPoseDelegate(): 'GPU'|'CPU' {
  let gl:WebGL2RenderingContext|null=null;
  try {
    gl=document.createElement('canvas').getContext('webgl2');
    if(!gl)return 'CPU';
    const debug=gl.getExtension('WEBGL_debug_renderer_info');
    return poseDelegateForRenderer(gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER));
  }catch{return 'GPU';}
  finally{try{gl?.getExtension('WEBGL_lose_context')?.loseContext();}catch{/* optional extension */}}
}
