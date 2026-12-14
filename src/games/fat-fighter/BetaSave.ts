import { parseHabit } from './DailyHabit';
import { CAMPAIGN, SAVE_VERSION, type Look, type Progress } from './Campaign';

const FORMAT='feizhai-fight.check-in';
export const MAX_BACKUP_BYTES=16_384;

type Bundle={format:typeof FORMAT;revision:1;createdAt:string;progress:Progress&{version:typeof SAVE_VERSION}};
const record=(value:unknown): value is Record<string,unknown> =>
  !!value && typeof value==='object' && !Array.isArray(value);
const looks:readonly Look[]=['original','cool','bright'];

export function encodeBackup(progress:Progress,date=new Date()):string {
  const bundle:Bundle={format:FORMAT,revision:1,createdAt:date.toISOString(),progress:{...progress,version:SAVE_VERSION}};
  return JSON.stringify(bundle,null,2)+'\n';
}

export function decodeBackup(text:string):Progress {
  if (new TextEncoder().encode(text).byteLength>MAX_BACKUP_BYTES) throw Error('备份文件过大。请选游戏导出的 JSON 文件。');
  let data:unknown;
  try { data=JSON.parse(text.replace(/^\uFEFF/,'')); } catch { throw Error('这不是有效的备份文件。'); }
  if(!record(data)||data.format!==FORMAT||data.revision!==1||!record(data.progress))throw Error('文件不是这款游戏导出的签到备份。');
  const p=data.progress;
  const next=p.next;
  if(p.version!==SAVE_VERSION||typeof next!=='number'||!Number.isInteger(next)||next<0||next>=CAMPAIGN.length||
    typeof p.cleared!=='boolean'||!looks.includes(p.look as Look)||
    (p.cleared && next!==CAMPAIGN.length-1)||
    (p.carry!==undefined&&(p.carry!==true||p.cleared||next<12))||
    (!p.cleared && p.look!=='original' && p.carry!==true)) {
    throw Error('备份里的关卡或造型记录不正确，现有签到没有改动。');
  }
  const habit = parseHabit(p.habit);
  if (p.habit !== undefined && !habit) throw Error('备份里的习惯签到日期不正确，现有进度没有改动。');
  return {next,cleared:p.cleared,look:p.look as Look,...(p.carry===true?{carry:true as const}:{}),...(habit?{habit}:{})};
}
