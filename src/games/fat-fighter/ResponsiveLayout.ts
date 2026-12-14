export type Surface = 'desktop' | 'mobile';
export function layoutFor(width:number, height:number, touchPrimary:boolean) {
  return {
    surface: (touchPrimary || width<=680 ? 'mobile' : 'desktop') as Surface,
    orientation: width>height?'landscape':'portrait',
    compact:height<=520
  } as const;
}

/** Layout is presentation only. Resizing never remounts a round or camera. */
export function bindResponsiveLayout(root:HTMLElement, onChange:()=>void):void {
  const touch=window.matchMedia('(pointer: coarse) and (hover: none)');
  const indicator=root.querySelector<HTMLElement>('#layout-indicator');
  let frame=0;
  const update=()=>{
    const w=document.documentElement.clientWidth||innerWidth;
    const {surface,orientation,compact}=layoutFor(w,innerHeight,touch.matches);
    if(root.dataset.layout===surface&&root.dataset.orientation===orientation&&root.dataset.compact===String(compact))return;
    root.dataset.layout=surface;
    root.dataset.orientation=orientation;
    root.dataset.compact=String(compact);
    if(indicator)indicator.textContent=surface==='mobile'
      ? `手机布局 · ${orientation==='landscape'?'横屏':'竖屏'}` : 'PC 布局';
    onChange();
  };
  const schedule=()=>{
    if(frame)return;
    frame=requestAnimationFrame(()=>{frame=0;update();});
  };
  update();
  window.addEventListener('resize',schedule,{passive:true});
  window.addEventListener('orientationchange',schedule,{passive:true});
  touch.addEventListener('change',schedule);
}
