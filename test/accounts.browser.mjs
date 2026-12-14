import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';

const storage = await mkdtemp(join(tmpdir(), 'fighter-accounts-'));
const data = join(storage, 'accounts.json');
const url = 'http://localhost:5173';
const entry = url + '/src/games/fat-fighter/index.html';
const key = 'fat-fighter.become-yourself.v1';
const want = selector => ({ visible: true, timeout: 15000 });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
  headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
let server;
async function startServer() {
  if (process.env.ACCOUNTS_EXTERNAL) return;
  server = spawn(process.execPath, ['scripts/local-play.mjs', '--dist'], {
    env: { ...process.env, FAT_FIGHTER_ACCOUNTS_FILE: data, BROWSER: 'none' }, stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    await Promise.race([
      new Promise((ok, fail) => {
        server.stdout.on('data', b => { if (b.toString().includes(url)) ok(); });
        server.on('exit', code => fail(Error('Local server exited: ' + code)));
        server.stderr.on('data', b => console.error(String(b)));
      }),
      new Promise((_,fail) => setTimeout(() => fail(Error('Local server start timed out')), 7000).unref())
    ]);
  } catch (e) { server.kill(); throw e; }
}
async function stopServer() { if (server) { const done = once(server, 'exit'); server.kill(); await done; server = undefined; } }
const authAPI = (cookie = '') => fetch(url + '/api/fighter-account', { headers: { Cookie: cookie } }).then(r => r.json());
async function flow(page, user, pass, register) {
  await page.click('#open-account');
  await page.waitForSelector('#account-form',want());
  if (register) await page.click('[data-account-action="register"]');
  await page.$eval('#account-name', el => el.value = '');
  await page.type('#account-name', user);
  await page.type('#account-password', pass);
  await page.click('#account-submit');
}
const pass = 'OnlyForTest-9372';
try {
  await startServer();
  assert.equal((await authAPI()).user, null);
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({width:1180,height:780});
  await page.goto(entry);
  await page.evaluate(k => localStorage.setItem(k,JSON.stringify({ next: 2, cleared: false, look:'original',version:2 })),key);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#chapter-select').value === '2');
  await page.click('#open-account');
  await page.waitForSelector('#account-form',want());
  if(process.env.ACCOUNTS_SHOTS) {
    await mkdir(process.env.ACCOUNTS_SHOTS,{recursive:true});
    await page.screenshot({path:join(process.env.ACCOUNTS_SHOTS,'登录界面.jpg'),type:'jpeg',quality:90});
  }
  await page.click('#account-guest');
  await page.waitForFunction(() => !document.querySelector('#account-dialog').open);
  await flow(page,'TesterOne',pass,true);
  await page.waitForFunction(() => /TesterOne/.test(document.querySelector('#player-profile-label').textContent) && document.querySelector('#chapter-select').value === '0');
  const [cookie] = (await page.browserContext().cookies()).filter(x=>x.name==='ff_account');
  assert.equal(cookie.httpOnly,true); assert.equal(cookie.sameSite,'Strict');
  assert.equal(await page.evaluate(()=>document.cookie.includes('ff_account')),false);
  const acc = (await authAPI(cookie.name+'='+cookie.value)).user;
  assert.equal(acc.name,'TesterOne');
  if (!process.env.ACCOUNTS_EXTERNAL) {
    const stored = await readFile(data,'utf8');
    assert.ok(!stored.includes(pass) && !stored.includes(cookie.value));
  }
  await page.evaluate(([k,id])=>localStorage.setItem(k+'.account.'+id,JSON.stringify({next:1,cleared:false,look:'original',version:2})),[key,acc.id]);
  if (!process.env.ACCOUNTS_EXTERNAL) { await stopServer(); await startServer(); }
  await page.reload();
  await page.waitForFunction(() => /TesterOne/.test(document.querySelector('#player-profile-label').textContent) && document.querySelector('#chapter-select').value === '1');
  await page.click('#open-account');
  await page.click('#account-logout');
  await page.waitForFunction(() => /游客/.test(document.querySelector('#player-profile-label').textContent) && document.querySelector('#chapter-select').value === '2');
  assert.equal((await authAPI(cookie.name+'='+cookie.value)).user,null);
  await flow(page,'testerone','WrongOnlyForTest',false);
  await page.waitForFunction(() => document.querySelector('#account-status').textContent.includes('不正确'));
  await page.type('#account-password',pass); await page.click('#account-submit');
  await page.waitForFunction(() => !document.querySelector('#account-dialog').open && document.querySelector('#chapter-select').value === '1');
  await page.setViewport({width:375,height:700,deviceScaleFactor:1,isMobile:true,hasTouch:true});
  await page.click('#open-account');
  await page.waitForSelector('#account-signed',want());
  assert.ok(await page.$eval('#account-dialog',el=>el.getBoundingClientRect().width<=375));
  if(process.env.ACCOUNTS_SHOTS) await page.screenshot({path:join(process.env.ACCOUNTS_SHOTS,'手机账号入口.jpg'),type:'jpeg',quality:88});
  assert.deepEqual(errors,[]);
  const staticPreview = await browser.createBrowserContext();
  const staticPage = await staticPreview.newPage();
  await staticPage.setRequestInterception(true);
  staticPage.on('request', r => r.url().endsWith('/api/fighter-account') ? r.respond({status:404,contentType:'text/html',body:'Not Found'}) : r.continue());
  await staticPage.goto(entry);
  await staticPage.click('#open-account');
  await staticPage.waitForFunction(() => document.querySelector('#account-status').textContent.includes('静态试玩版'));
  await staticPage.click('#account-guest');
  await staticPage.click('#start-btn');
  await staticPage.waitForFunction(() => document.querySelector('#game').dataset.phase === 'fight',{timeout:15000});
  console.log('PASS register / bad password / login / restart / logout / separate guest and account saves / mobile / static guest first fight');
} finally { await browser.close(); await stopServer(); await rm(storage,{recursive:true,force:true}); }
