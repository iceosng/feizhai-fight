import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const DAY = 86_400_000;
const COOKIE = 'ff_account';
const blank = () => ({ users: {}, sessions: {} });
const digest = token => createHash('sha256').update(token).digest('hex');
const player = u => ({ id: u.id, name: u.name });
const usernameOK = name => typeof name === 'string' && /^[a-zA-Z][a-zA-Z0-9_]{2,19}$/.test(name);
const passwordOK = pass => typeof pass === 'string' && pass.length >= 10 && Buffer.byteLength(pass) <= 128;
const reply = (res, status, value, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(value));
};
async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') return null;
  let size = 0, chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= 2048) chunks.push(chunk);
  }
  if (size > 2048) return null;
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return null; }
}

// Local/opt-in HTTPS, single Node instance. No credentials in web storage.
export function createAccountsApi({ file = process.env.FAT_FIGHTER_ACCOUNTS_FILE || join(homedir(), '.fat-fighter', 'accounts-v1.json'),
  httpsOrigin } = {}) {
  const loaded = readFile(file, 'utf8').then(JSON.parse).catch(error => {
    if (error.code === 'ENOENT') return blank();
    throw error;
  });
  void loaded.catch(() => {});
  let queue = Promise.resolve(), pending = 0;
  const attempts = new Map();
  function withStore(fn) {
    pending++;
    const result = queue.then(async () => fn(await loaded));
    queue = result.catch(() => {}).finally(() => pending--);
    return result;
  }
  async function persist(state, data) {
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    const temp = file + '.' + randomBytes(8).toString('hex') + '.tmp';
    await writeFile(temp, JSON.stringify(data), { mode: 0o600, flag: 'wx' });
    await rename(temp, file);
    Object.assign(state, data);
  }
  const cookie = (token, ttl, secure) =>
    COOKIE + '=' + token + '; Path=/api/fighter-account; HttpOnly; SameSite=Strict; Max-Age=' + ttl + (secure ? '; Secure' : '');
  const dummySalt = randomBytes(16);
  const rate = addr => {
    const now = Date.now();
    for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
    const bucket = attempts.get(addr) ?? { until: now + 60_000, count: 0 };
    if (!attempts.has(addr) && attempts.size >= 256) return false;
    attempts.set(addr, bucket);
    return ++bucket.count <= 12;
  };
  async function handle(req, res, next) {
    if (req.url?.split('?')[0] !== '/api/fighter-account') return next();
    const host = req.headers.host;
    const secure = !!httpsOrigin && host === new URL(httpsOrigin).host;
    const addr = req.socket.remoteAddress;
    const localhost = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host ?? '')
      && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(addr);
    if (!localhost && !secure) return reply(res, 403, { error: '账号仅在本机地址或配置过的 HTTPS 地址可用。当前可用游客试玩。' });
    const origin = secure ? httpsOrigin : 'http://' + host;
    if ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site')
      return reply(res, 403, { error: '请从游戏页面打开登录。' });
    if (req.method !== 'GET' && (req.method !== 'POST' || req.headers.origin !== origin))
      return reply(res, 403, { error: '请从游戏页面提交。' });
    if (pending >= 24) return reply(res, 503, { error: '服务器有点忙，请稍后再试。' });
    const token = req.headers.cookie?.match(/(?:^|;\s*)ff_account=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
    const sid = token && digest(token);
    try {
      if (req.method === 'GET') return await withStore(state => {
        const session = sid && state.sessions[sid];
        const user = session && session.until > Date.now() && state.users[session.user];
        return reply(res, 200, { user: user ? player(user) : null });
      });
      if (!rate(addr)) return reply(res, 429, { error: '尝试过于频繁，请一分钟后再试。' });
      const input = await body(req);
      if (!input || !['register', 'login', 'logout'].includes(input.action))
        return reply(res, 400, { error: '请通过游戏里的登录界面提交。' });
      if (pending >= 24) return reply(res, 503, { error: '服务器有点忙，请稍后再试。' });
      await withStore(async state => {
        const sessions = Object.fromEntries(Object.entries(state.sessions).filter(([, v]) => v.until > Date.now()));
        if (sid) delete sessions[sid];
        if (input.action === 'logout') {
          if (sid && Object.hasOwn(state.sessions, sid)) await persist(state, { sessions });
          return reply(res, 200, { user: null }, { 'Set-Cookie': cookie('', 0, secure) });
        }
        const { name, pass } = input;
        if (!usernameOK(name) || !passwordOK(pass))
          return reply(res, 400, { error: '用户名须为 3–20 位字母、数字或下划线，字母开头；密码至少 10 位，最多 128 字节。' });
        const key = name.toLowerCase();
        let user = Object.hasOwn(state.users, key) ? state.users[key] : undefined;
        let users = state.users;
        if (input.action === 'register') {
          if (user) return reply(res, 409, { error: '这个用户名已被使用。' });
          if (Object.keys(users).length >= 250) return reply(res, 503, { error: '本次内测注册已满。' });
          const salt = randomBytes(16);
          user = { id: randomBytes(16).toString('hex'), name, salt: salt.toString('hex'),
            hash: (await derive(pass, salt, 64)).toString('hex') };
          users = { ...users, [key]: user };
        } else {
          const hash = await derive(pass, user ? Buffer.from(user.salt, 'hex') : dummySalt, 64);
          if (!user || !timingSafeEqual(hash, Buffer.from(user.hash, 'hex')))
            return reply(res, 401, { error: '用户名或密码不正确。' });
        }
        const current = Object.entries(sessions).filter(([, v]) => v.user === key).sort((a, b) => b[1].until - a[1].until);
        for (const [old] of current.slice(4)) delete sessions[old];
        const newToken = randomBytes(32).toString('base64url');
        sessions[digest(newToken)] = { user: key, until: Date.now() + 7 * DAY };
        await persist(state, { users, sessions });
        reply(res, 200, { user: player(user) }, { 'Set-Cookie': cookie(newToken, 7 * DAY / 1000, secure) });
      });
    } catch {
      if (!res.headersSent && !res.destroyed) reply(res, 503, { error: '账号存储暂不可用，仍能以游客试玩。' });
    }
  }
  return { handle };
}
