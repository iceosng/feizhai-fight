import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';

const target=process.env.HERO_STUDIO_SHOTS;
assert(target,'set HERO_STUDIO_SHOTS to a folder');
await mkdir(target,{recursive:true});
const studio={
  name:'hero-inspection-only',
  configureServer(server){
    server.middlewares.use('/__hero-studio',(_req,res)=>{
      res.setHeader('Content-Type','text/html');
      res.end('<!doctype html><meta charset=utf-8><style>body{margin:0;overflow:hidden;background:#eee1d5}canvas{display:block}</style>');
    });
  }
};
const app=await createServer({server:{host:'127.0.0.1',port:5658,strictPort:true,watch:null,hmr:false},plugins:[studio]});
await app.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN,headless:true,pipe:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  await page.setViewport({width:1280,height:760,deviceScaleFactor:1});
  await page.goto('http://127.0.0.1:5658/__hero-studio');
  const status=await page.evaluate(async ()=>{
    const T=await import('/node_modules/three/build/three.module.js');
    const {PlayerFighter}=await import('/src/games/fat-fighter/fighters/PlayerFighter.ts');
    const {prepareBlenderHeroes}=await import('/src/games/fat-fighter/characters/BlenderHeroes.ts');
    const loaded=await prepareBlenderHeroes();
    const world=new T.Scene();
    const background=new T.Color('#e6d9d4');
    world.background=background;
    world.fog=new T.FogExp2(background,.035);
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(innerWidth,innerHeight);
    renderer.setClearColor(background);
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.10;
    document.body.append(renderer.domElement);
    world.add(new T.HemisphereLight('#fff2e4','#b4a0aa',1.85));
    const lamp=(color,intensity,pos)=>{
      const l=new T.DirectionalLight(color,intensity);
      l.position.set(...pos); world.add(l); return l;
    };
    const key=lamp('#fff3df',2.35,[-3.5,5.8,4.5]);
    key.castShadow=true;key.shadow.mapSize.set(1536,1536);key.shadow.normalBias=.022;
    key.shadow.camera.left=-4;key.shadow.camera.right=4;key.shadow.camera.top=5;key.shadow.camera.bottom=-3;
    lamp('#ffcbc1',1.55,[2.6,4.5,-3.5]);
    lamp('#dadcff',.58,[3,2,4]);
    const floor=new T.Mesh(new T.PlaneGeometry(80,80),new T.MeshStandardMaterial({color:'#e3d1c8',roughness:.94}));
    floor.rotateX(-Math.PI/2);floor.position.y=-.009;floor.receiveShadow=true;world.add(floor);
    const heroes=['original','xiaoman'].map((who)=>{
      const f=new PlayerFighter();f.init(world);f.setAvatar(who);f.setPortrait(true);return f;
    });
    const camera=new T.PerspectiveCamera(34,innerWidth/innerHeight,.1,55);
    window.drawHeroStudio=(angle,stage)=>{
      heroes.forEach((f,i)=>{
        f.setGrowth(stage,'original',true);
        for(let frame=0;frame<5;frame++)f.update(.038);
        f.model.position.set(i?1.095:-1.095,0,.22);
        f.model.rotation.set(0,angle+(i?.035:-.065),0);
        f.model.traverse(n=>{if(n.isMesh){n.castShadow=true;n.receiveShadow=false;}});
      });
      camera.position.set(.02,2.31,6.66);camera.lookAt(0,1.67,0);
      renderer.render(world,camera);
      return heroes.map(f=>f.model.userData.blenderAvatar);
    };
    return {loaded, active:window.drawHeroStudio(0,0)};
  });
  assert.deepEqual(status,{loaded:2,active:['original','xiaoman']});
  await page.screenshot({path:join(target,'01-Blender双主角-开局正面.png')});
  await page.evaluate(()=>window.drawHeroStudio(.98,0));
  await page.screenshot({path:join(target,'02-Blender双主角-开局侧前.png')});
  await page.evaluate(()=>window.drawHeroStudio(0,21));
  await page.screenshot({path:join(target,'03-Blender双主角-终章正面.png')});
  console.log('Neutral studio: same two Blender assets used by the game, front, near side and final-fit views.');
}finally{await browser.close();await app.close();}
