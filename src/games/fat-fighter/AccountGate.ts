import './account.css';
import { setPlayerProfile } from './PlayerStorage';

type Account = { id: string; name: string };
type Reply = { user: Account | null };
type Action = 'register' | 'login' | 'logout';
const node = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function request(action?: Action, name?: string, pass?: string): Promise<Reply> {
  const response = await fetch('/api/fighter-account', {
    cache: 'no-store', credentials: 'same-origin', headers: action ? {'Content-Type':'application/json'} : {},
    signal: AbortSignal.timeout(4000),
    ...(action ? { method: 'POST', body: JSON.stringify({action, name, pass}) } : {}),
  });
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('当前是静态试玩版，可以用游客进入。账号功能需连接游戏服务器。');
  const data = await response.json();
  if (!response.ok) throw Error(data.error || '暂时无法连接账号服务。');
  if (!(data.user === null || (typeof data.user?.id === 'string' && /^[a-f0-9]{32}$/.test(data.user.id) &&
    typeof data.user.name === 'string'))) throw Error('当前没有可用的账号服务。');
  return data;
}

export function bindAccountGate(onChange: () => void, onReady: () => void): void {
  const dialog = node<HTMLDialogElement>('account-dialog');
  const form = node<HTMLFormElement>('account-form');
  const status = node('account-status');
  const opener = node<HTMLButtonElement>('open-account');
  const label = node('player-profile-label');
  const name = node<HTMLInputElement>('account-name');
  const pass = node<HTMLInputElement>('account-password');
  const submit = node<HTMLButtonElement>('account-submit');
  const tabs = node('account-tabs');
  const signed = node('account-signed');
  const logout = node<HTMLButtonElement>('account-logout');
  const guest = node<HTMLButtonElement>('account-guest');
  const dismiss = node<HTMLButtonElement>('account-dismiss');
  let choice: Exclude<Action, 'logout'> = 'login';
  let available = false, busy = false, user: Account | null = null;
  let openerClicked = false;
  const fallback = '当前账号服务不可用，仍可游客试玩。';
  function render(): void {
    label.textContent = user ? user.name + ' · 独立本机存档' : '游客 · 本机存档';
    opener.textContent = user ? '我的账号' : '登录 / 注册';
    form.hidden = !available || !!user;
    tabs.hidden = form.hidden;
    signed.hidden = !user;
    guest.textContent = user ? '返回游戏' : '游客试玩';
    node('account-signed-name').textContent = user?.name ?? '';
    submit.textContent = choice === 'register' ? '创建账号' : '登录';
    pass.autocomplete = choice === 'register' ? 'new-password' : 'current-password';
    for (const b of tabs.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.accountAction === choice));
    for (const b of [submit, logout, guest, dismiss]) b.disabled = busy;
  }
  function apply(result: Reply): void {
    const old = user?.id;
    user = result.user;
    setPlayerProfile(user?.id ?? null);
    available = true;
    if (old !== user?.id) onChange();
    render();
  }
  opener.addEventListener('click', () => {
    openerClicked = true;
    status.textContent = available ? '' : '正在检查账号服务…';
    render();
    dialog.showModal();
    if (!available) void request().then(result => { apply(result); status.textContent = ''; })
      .catch(e => { status.textContent = e instanceof Error ? e.message : fallback; });
  });
  void request().then(result => {
    const root = node('game');
    if (!openerClicked && root.dataset.phase === 'menu' && !node('intro-screen').hidden && !root.querySelector('dialog[open]')) apply(result);
  }).catch(() => {}).finally(onReady);
  tabs.addEventListener('click', e => {
    const value = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.accountAction;
    if (busy || (value !== 'login' && value !== 'register')) return;
    choice = value; status.textContent = ''; render(); pass.value = ''; name.focus();
  });
  const close = () => { if (!busy) dialog.close(); };
  guest.addEventListener('click', close);
  dismiss.addEventListener('click', close);
  dialog.addEventListener('close', () => { pass.value = ''; });
  dialog.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
  async function perform(action: Action): Promise<void> {
    if (busy) return;
    busy = true;
    // Keep the input out of visible status, storage and console.
    const requestName = name.value.trim(), requestPassword = pass.value;
    pass.value = '';
    status.textContent = '正在提交…'; render();
    try {
      apply(await request(action, action === 'logout' ? undefined : requestName, action === 'logout' ? undefined : requestPassword));
      dialog.close();
    } catch (e) {
      status.textContent = e instanceof Error ? e.message : fallback;
    } finally { busy = false; render(); }
  }
  form.addEventListener('submit', e => { e.preventDefault(); void perform(choice); });
  logout.addEventListener('click', () => { void perform('logout'); });
  render();
}
