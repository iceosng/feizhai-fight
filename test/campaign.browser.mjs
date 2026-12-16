import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const port = process.env.CAMPAIGN_SHOTS ? 5188 : 5189;
const server = await preview({ preview: { host: '127.0.0.1', port, strictPort: true } });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium', headless: true, pipe: true, dumpio: Boolean(process.env.CHROME_DEBUG),
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
const key = 'fat-fighter.become-yourself.v1';
const out = process.env.CAMPAIGN_SHOTS;
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
const url = `http://127.0.0.1:${port}/src/games/fat-fighter/index.html`;
const visible = (selector) => page.waitForSelector(selector, { visible: true, timeout: 15000 });
const phase = (p) => page.waitForFunction((p) => document.querySelector('#game').dataset.phase === p, { timeout: 15000, polling: 30 }, p);
const seed = async (save) => {
  if (page.url() !== url) await page.goto(url);
  await page.evaluate(([k, v]) => v ? localStorage.setItem(k, JSON.stringify({ ...v, version: 2 })) : localStorage.removeItem(k), [key, save]);
  await page.reload();
};
try {
  await page.setViewport({width: 1120, height: 680});
  if (out) {
    await mkdir(out, {recursive: true});
    await page.evaluateOnNewDocument(() => {
      const timer = window.setTimeout.bind(window);
      window.setTimeout = (fn, delay, ...args) => timer(fn, delay >= 500 ? 180 : delay, ...args);
    });
    for (let index = Number(process.env.CAMPAIGN_SHOTS_START ?? 0); index < 21; index++) {
      await seed({next:index, cleared: false, look:'original'});
      await visible('#chapter-select');
      assert.equal(await page.$eval('#game', (el) => el.dataset.growth), String(index));
      await page.click('#start-btn');
      await phase('fight');
      const info = await page.$eval('#round-badge', (b) => b.textContent);
      assert.equal(info, `${index + 1} / 21`);
      await page.screenshot({path:join(out, `${String(index + 1).padStart(2, '0')}.jpg`), type:'jpeg', quality:94});
      console.log('Captured', info, await page.$eval('#npc-name', (n) => n.textContent));
    }
    await seed({next:20, cleared:true, look:'original'});
    await visible('#view-look');
    await page.click('#view-look');
    await visible('#outfit-options');
    for (const look of ['cool','bright']) {
      await page.click(`button[data-look="${look}"]`);
      await page.screenshot({path:join(out, `mirror-${look}.jpg`), type:'jpeg', quality:94});
    }
  } else {
    // Use the real app entry point with deterministic virtual time. WebGL runs
    // normally for real screenshots above; skip draw calls here for speed only.
    await page.evaluateOnNewDocument(() => {
      let now = 0;
      const callbacks = new Map();
      let handle = 0;
      Object.defineProperty(performance, 'now', {value:() => now});
      window.requestAnimationFrame = (fn) => { callbacks.set(++handle, fn); return handle; };
      window.cancelAnimationFrame = (id) => callbacks.delete(id);
      window.__tick = () => {
        now += 40;
        const frames = Array.from(callbacks.values());
        callbacks.clear();
        for (const fn of frames) fn(now);
      };
      for (const Constructor of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
        for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
          if (Constructor?.prototype[method]) Constructor.prototype[method] = () => {};
        }
      }
      const timer = window.setTimeout.bind(window);
      window.setTimeout = (fn, delay, ...args) => timer(fn, typeof delay === 'number' && delay >= 500 ? 12 : delay, ...args);
      Math.random = () => 0.89;
    });
    await page.goto(url);
    await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({next:12, cleared:true, look:'bright'})), key);
    await page.reload();
    assert.equal(await page.$eval('#chapter-select', (e) => e.value), '12');
    assert.equal(await page.$eval('#view-look', (e) => e.hidden), true);
    assert.equal(await page.$eval('#check-in-count', (e) => e.textContent), '已通关 12 / 21');
    await seed(null);
    assert.equal(await page.$$eval('#chapter-select option:enabled', (opts) => opts.length), 1);
    assert.equal(await page.$eval('#habit-entry-count', el => el.textContent), '日常打卡 0 / 21 天');
    await page.click('#open-check-in');
    await page.waitForSelector('#check-in-map[open]', {visible: true});
    assert.equal(await page.$$eval('#check-in-grid button:disabled', els => els.length), 20);
    assert.equal(await page.$eval('#check-in-grid button[data-day="1"]', el => el.dataset.status), 'ready');
    await page.click('#check-in-grid button[data-day="1"]');
    assert.equal(await page.$eval('#check-in-map', el => el.open), false);
    await page.evaluate(() => document.querySelector('#chapter-select').value = '5'); // A stale bookmark cannot bypass the lock.
    await page.click('#start-btn');
    await phase('fight');
    assert.equal(await page.$eval('#game', (el) => el.dataset.growth), '0');
    const defeatQuotes = new Set();
    for (let i = 1; i <= 21; i++) {
      assert.equal(await page.$eval('#round-badge', (b) => b.textContent), `${i} / 21`);
      const introduction = await page.$eval('#dialogue', (el) => el.textContent);
      await page.evaluate(() => { for (let t = 0; t < 2400 && document.querySelector('#game').dataset.phase === 'fight'; t++) window.__tick(); });
      await visible('#restart-btn');
      const quote = await page.$eval('#defeat-quote', (el) => el.textContent);
      assert.match(await page.$eval('#victory-stats', el=>el.textContent), i === 21 ? /通关后就能去镜前看看/ : /通关后解锁下一关/);
      assert.equal(await page.$eval('#check-in-count', el=>el.textContent), `已通关 ${i-1} / 21`);
      if(i < 21) assert.equal(await page.$eval(`#check-in-grid [data-day="${i+1}"]`, el=>el.disabled), true);
      assert.match(quote, /^「.{8,}」$/);
      defeatQuotes.add(quote);
      if (i === 1) {
        await page.click('#restart-btn');
        await phase('fight');
        await page.evaluate(() => { for (let t = 0; t < 2400 && document.querySelector('#game').dataset.phase === 'fight'; t++) window.__tick(); });
        await visible('#restart-btn');
        assert.notEqual(await page.$eval('#defeat-quote', (el) => el.textContent), quote, 'loss dialogue rotates on retry');
      }
      await page.click('#restart-btn');
      await phase('fight');
      assert.equal(await page.$eval('#round-badge', (b) => b.textContent), `${i} / 21`);
      assert.equal(await page.$eval('#dialogue', (el) => el.dataset.cue), 'retry');
      assert.notEqual(await page.$eval('#dialogue', (el) => el.textContent), introduction);
      const outcome = await page.evaluate((i) => {
        const root = document.querySelector('#game');
        const hold = (down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: 'Shift', code:'ShiftLeft', shiftKey: down }));
        const fire = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { key: code, code }));
        let guarding = false, lastFire = -50, attacks = 0;
        for (let tick = 0; tick < 4000 && root.dataset.phase === 'fight'; tick++) {
          const telegraph = document.querySelector('#telegraph');
          const warning = telegraph.classList.contains('show') && !telegraph.textContent.includes('假动作');
          if (warning !== guarding) { hold(warning); guarding = warning; }
          const counter = !document.querySelector('#counter-prompt').hidden;
          const onlyCounter = i === 3 || i === 8;
          const enough = tick - lastFire >= (i === 10 ? 26 : 13);
          if (!warning && enough && (!onlyCounter || counter)) {
            fire(i === 5 || attacks++ % 3 === 0 ? 'Space' : attacks % 3 === 2 ? 'ArrowDown' : 'ArrowUp');
            lastFire = tick;
          }
          window.__tick();
        }
        if (guarding) hold(false);
        return [root.dataset.phase, document.querySelector('#player-hp').style.width,
          document.querySelector('#npc-hp').style.width, document.querySelector('#dialogue').dataset.cue,
          document.querySelector('#dialogue').textContent, document.querySelector('#banner-text').textContent];
      }, i);
      assert.equal(outcome[0], 'end', `failed to finish round ${i}: ${outcome}`);
      assert.equal(outcome[2], '0%', `won round ${i}: ${outcome}`);
      assert.equal(outcome[3], 'win');
      assert.match(outcome[4], /你：/);
      assert.equal(outcome[5], i === 1 ? '首通 · 下一站：家里卧室' :
        i === 21 ? '战役通关 · 去镜前看看' : `第 ${i} 关 · 首通`);
      assert.equal(await page.$eval('#game', (el) => el.dataset.growth), String(i));
      assert.equal(await page.$eval('#check-in-count', el=>el.textContent), `已通关 ${i} / 21`);
      assert.equal(await page.$eval(`#check-in-grid [data-day="${i}"]`, el=>el.dataset.status), 'stamped');
      if(i < 21) assert.equal(await page.$eval(`#check-in-grid [data-day="${i+1}"]`, el=>el.dataset.status), 'ready');
      console.log('Defeat + retry + win', i, quote, outcome[4].replace('\n', ' / '));
      if (i < 21) {
        await phase('fight');
        if (i === 6) {
          await page.reload();
          assert.equal(await page.$eval('#chapter-select', (el) => el.value), '6');
          await page.click('#start-btn');
          await phase('fight');
        }
      }
    }
    assert.equal(defeatQuotes.size, 21);
    await phase('mirror');
    assert.equal(await page.$eval('#game', (el) => el.dataset.growth), '21');
    await page.evaluate(() => { for (let t = 0; t < 55; t++) window.__tick(); });
    await visible('#outfit-options');
    await page.click('button[data-look="cool"]');
    assert.equal(await page.$eval('button[data-look="cool"]', (el) => el.getAttribute('aria-pressed')), 'true');
    await page.click('#back-chapters');
    await phase('menu');
    await page.reload();
    await visible('#view-look');
    await page.click('#view-look');
    assert.equal(await page.$eval('#outfit-status', (el) => el.textContent), '已选：夜行霓虹 · 帅气');
    const { habit, ...campaign } = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
    assert.deepEqual(campaign, {next:20, cleared:true, look:'cool', version:2});
    assert.deepEqual(habit.days, [], 'finishing fights never claims a calendar stamp');
    assert.match(habit.finished, /^\d{4}-\d{2}-\d{2}$/);
    console.log('Browser campaign: day locks, failed attempts do not stamp, all 21 wins stamp in order, old save, reload, finale.');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
