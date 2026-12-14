import { parseHabit, type DailyHabit } from './DailyHabit';

export type Rule = 'classic' | 'heal' | 'clock' | 'feint' | 'jab' | 'decoy' | 'patience'
  | 'echo' | 'trap' | 'guard' | 'rematch' | 'mirror'
  | 'rally' | 'stamps' | 'change' | 'spare' | 'manual' | 'showoff' | 'warmup' | 'streak';
export interface Beat {
  text: string;
  duration: number;
  direction: 'left' | 'right';
  recovery: number;
  damage: number;
  fake?: boolean;
}
export interface Stage {
  id: string; name: string; scene: string; line: string; hint: string; win: string;
  rule: Rule; color: number; hp: number; interval: number; body: 0 | 1 | 2;
  emblem: string; beats: Beat[];
}
const hit = (text: string, duration: number, direction: Beat['direction'], damage = 14, recovery = 1250): Beat =>
  ({ text: `${text} · 向${direction === 'left' ? '左' : '右'}闪或格挡`, duration, direction, damage, recovery });
const fake = (duration = 540): Beat => ({ text: '假动作 · 先别闪', duration, direction: 'left', damage: 0, recovery: 0, fake: true });
const stage = (id: string, name: string, scene: string, line: string, hint: string, win: string,
  rule: Rule, color: number, hp: number, interval: number, body: Stage['body'], emblem: string, beats: Beat[]): Stage =>
  ({ id, name, scene, line, hint, win, rule, color, hp, interval, body, emblem, beats });

export const CAMPAIGN: readonly Stage[] = [
  stage('delivery', '外卖巨人', '第一幕 · 出门', '都到门口了，不吃完这单再走？', '看抬手预警，格挡或闪开，再反击。', '先跨出门槛。', 'classic', 0xf18b51, 55, 2300, 0, '盒', [hit('保温箱重拳', 1080, 'right', 10), hit('反手送达', 950, 'left', 10)]),
  stage('duvet', '被窝领主', '第一幕 · 出门', '再躺五分钟。', '被打中会让他回血，稳稳挡住再打。', '五分钟到。', 'heal', 0x7c91dd, 55, 1900, 0, '眠', [hit('枕头闷击', 1070, 'left'), hit('被角扫来', 930, 'right')]),
  stage('tomorrow', '明日先生', '第一幕 · 出门', '等准备好了再打。', '刚开局或防住后，护盾短暂失效。', '现在就开始。', 'clock', 0xe1a92c, 56, 1700, 0, '钟', [hit('铃响前', 997, 'right'), hit('明日再议', 840, 'left')]),
  stage('scroll', '短视频三头怪', '第一幕 · 出门', '下一条肯定更好看。', '假动作没有伤害，等真正的方向提示。', '看这一拳就够了。', 'feint', 0xfa5b8b, 67, 1530, 0, '刷', [fake(470), hit('中间这颗来真的', 720, 'right'), fake(650), hit('左边这颗出手', 820, 'left')]),
  stage('judge', '满分裁判', '第一幕 · 出门', '没有满分，交什么卷？', '只有直拳能打掉第一层牌子。之后任选招式。', '不完美，也能交卷。', 'jab', 0x8bc8bb, 70, 1620, 0, '分', [hit('扣十分', 890, 'right'), hit('满分标准', 800, 'left')]),
  stage('boba', '珍珠暴君', '第二幕 · 夜市', '免费的第二杯，不要白不要。', '先摇杯假动作，再出真拳；等方向提示。', '这杯留给下次。', 'feint', 0xbc79da, 74, 1500, 1, '茶', [fake(), hit('珍珠快拳', 760, 'left'), hit('杯壁重击', 910, 'right', 17)]),
  stage('decoy', '省事代打王', '第二幕 · 夜市', '走捷径啊，我替你打。', '预警期间打中的是纸人，防住后再打本体。', '这一步我自己走。', 'decoy', 0x77ce76, 74, 1420, 0, '替', [hit('纸人扑来', 890, 'left'), hit('换一个替身', 860, 'right')]),
  stage('face', '面子门神', '第二幕 · 夜市', '对了，大家都在看你。', '先成功防住一招，抓反击窗口再出手。', '有人看，也没关系。', 'patience', 0xde5c51, 58, 1330, 0, '面', [hit('盯梢拳', 860, 'right', 13, 1450), hit('起哄', 778, 'left', 15, 1450)]),
  stage('echo', '回音双胞胎', '第二幕 · 夜市', '刚才那句话你听清楚了吗？', '半血时第二个回音会立刻蓄力，别追拳。', '我不用每句话都信。', 'echo', 0x78b9f5, 76, 1570, 0, '回', [hit('第一重回音', 900, 'left'), hit('第二重回音', 740, 'right', 18)]),
  stage('sunk', '沉没成本店长', '第二幕 · 夜市', '都打两拳了，再打一拳就值了。', '连打第三拳会踩陷阱。前两拳后停一拍。', '已经打出的拳，不用追回来。', 'trap', 0xf98bba, 89, 1400, 0, '账', [hit('继续加码', 870, 'right'), hit('账单追来', 800, 'left', 17)]),
  stage('post', '甩锅邮差', '第三幕 · 上楼', '反正这不归我管。', '不要一直闪，用格挡接住一次，卸下护盾。', '这一次，我来接。', 'guard', 0x55cfc0, 84, 1450, 0, '件', [hit('退件包裹', 940, 'right'), hit('紧急包裹', 850, 'left', 17)]),
  stage('quit', '算了魔王', '第三幕 · 上楼', '这招你上次没防住。', '他会重放最近打中你的那一招；等方向提示。', '失败过，还能再来。', 'rematch', 0xc36df5, 103, 1320, 0, '算', [hit('先老样子', 900, 'left', 17), hit('换个方向', 770, 'right', 19)]),
  stage('battery', '低电量骑士', '第四幕 · 习惯大楼', '我还有百分之二的电，够我找出九十九个理由不动。', '连续四秒没打中，他就会插电回血。保持节奏。', '电量很低，也能先做一点。', 'rally', 0xdac952, 94, 1470, 0, '电', [hit('省电横扫', 980, 'right', 15), hit('充电反推', 810, 'left', 16)]),
  stage('stamps', '打卡盖章机', '第四幕 · 习惯大楼', '请扫码打卡！人来不来不重要，早上九点那一帧要好看。', '连续两种不同动作能盖章加伤。别只做同一招。', '今天做了，不只是签到了。', 'stamps', 0xe58c66, 96, 1430, 0, '章', [hit('上班打卡', 900, 'left', 16), hit('迟到补签', 830, 'right', 16)]),
  stage('vending', '借口售货机', '第四幕 · 习惯大楼', '选择你的借口：太冷、太热、星期一。投钱还有神秘款。', '重招和普通直拳换着打，别反复选同一个按钮。', '这次我不投币了。', 'change', 0x6cc3a8, 100, 1420, 0, '借', [hit('售出一个借口', 980, 'right', 17), hit('找零追击', 800, 'left', 17)]),
  stage('bowling', '全有全无保龄球', '第四幕 · 习惯大楼', '十个瓶必须全倒。倒九个就当你没来过。还有，鞋租金不退。', '先打掉挡板再追击。挨到实打，它会重新架盾。', '倒一个瓶也算进步。', 'spare', 0xf9a7cb, 98, 1400, 0, '全', [hit('全倒冲击', 910, 'left', 15), hit('补中摆击', 780, 'right', 16)]),
  stage('manual', '说明书管理员', '第五幕 · 最后一段楼梯', '欢迎阅读快速指南。第一部分：快速指南的阅读说明。', '先成功防住两次。格挡或闪避都算。', '我先做，不等第三份说明。', 'manual', 0x8ebbe3, 87, 1440, 0, '册', [hit('第一步：别慌', 910, 'right', 16), hit('第二步：别等', 840, 'left', 17)]),
  stage('compare', '别人家投影仪', '第五幕 · 最后一段楼梯', '欢迎观看别人家的人生高光。字幕下方是我的酸味弹幕。', '半血后虚荣心上头，投影打一串快拳。别被字幕晃到。', '别人的进度条，不是我的日历。', 'showoff', 0xb992f7, 120, 1460, 0, '映', [hit('投影重放', 1040, 'right', 18), hit('下一张', 870, 'left', 18)]),
  stage('elevator', '躺赢电梯', '第五幕 · 最后一段楼梯', '电梯正在下班。上楼请等一位志愿者帮你按按钮。', '前两次命中只点亮楼层灯，第三次才伤他。', '电梯不开，我自己上。', 'warmup', 0x91aac9, 97, 1430, 0, '梯', [hit('下降警报', 955, 'left', 17), hit('门板横扫', 780, 'right', 17)]),
  stage('eraser', '断签橡皮擦', '第五幕 · 最后一段楼梯', '昨天没做到？那前面二十页我可就全擦了。', '防住一招就能留下印记。带印记的下一次命中会更重。', '断一天，也能从今天接着来。', 'streak', 0xeb8a92, 126, 1320, 0, '续', [hit('擦掉昨天', 890, 'right', 18), hit('补签警告', 790, 'left', 19)]),
  stage('future', '未来的自己', '第五幕 · 天台', '你还要用同一招，做同一个选择吗？', '镜像会挡连续同类攻击，换招或抓住反击。', '原来我可以是这个样子。', 'mirror', 0x95a8ff, 119, 1300, 2, '我', [hit('镜像直拳', 980, 'right', 18), hit('镜像追击', 750, 'left', 17), hit('最后一步', 885, 'right', 20)]),
];

export const STAGE_LOCATIONS = ["自家门外", "家里卧室", "停摆钟楼", "短视频直播间", "满分考场", "霓虹奶茶街", "纸人复印店", "围观剧场", "回音地铁站", "无限账单店", "包裹分拣站", "暴雨楼梯间", "电量急诊室", "打卡办事大厅", "便利店自助角", "保龄球走廊", "说明书档案室", "比较放映厅", "罢工电梯间", "空白日历走廊", "落日天台"] as const;

export const LOOKS = {
  original: { label: '保持原样', colors: {} },
  cool: { label: '夜行霓虹 · 帅气', colors: { top: 0x303963, pants: 0x181e35, trim: 0x59e8ff, cuff: 0x263d69, glove: 0x5669af } },
  bright: { label: '晨光绚彩 · 漂亮', colors: { top: 0xec83bd, pants: 0x70519f, trim: 0xffeebc, cuff: 0xaa4e95, glove: 0xfcb0ca } },
} as const;
export type Look = keyof typeof LOOKS;
export const CAMPAIGN_KEY = 'fat-fighter.become-yourself.v1';
export interface Progress { next: number; cleared: boolean; look: Look; carry?: true; habit?: DailyHabit }
export const SAVE_VERSION = 2;
export function readProgress(raw: string | null): Progress {
  const empty: Progress = { next: 0, cleared: false, look: 'original' };
  if (!raw) return empty;
  try {
    const v = JSON.parse(raw);
    const old = !!v && v.version == null;
    const limit = old ? 13 : CAMPAIGN.length;
    if (!v || (!old && v.version !== SAVE_VERSION) || !Number.isInteger(v.next) || v.next < 0 || v.next >= limit) return empty;
    const storedLook = v.look === 'cool' || v.look === 'bright' ? v.look : 'original';
    if (old) {
      // The previous rooftop no longer completes the campaign; retain unlocked selection for the new rooftop.
      return v.cleared === true ? { next: 12, cleared:false, look:storedLook, carry:true }
        : { next:v.next, cleared:false, look:'original' };
    }
    const habit = parseHabit(v.habit);
    const dayTrack = habit ? { habit } : {};
    if (v.cleared === true) return { next:CAMPAIGN.length-1, cleared:true, look:storedLook, ...dayTrack };
    return v.carry === true ? { next:v.next, cleared:false, look:storedLook, carry:true, ...dayTrack }
      : { next:v.next, cleared:false, look:'original', ...dayTrack };
  } catch { return empty; }
}

/** Check-ins are contiguous first clears, never visits, device dates, or retries. */
export type CheckInStatus = 'stamped' | 'ready' | 'locked';
export function checkInTotal(progress: Progress): number {
  return progress.cleared ? CAMPAIGN.length : progress.next;
}
export function checkInStatus(progress: Progress, index: number): CheckInStatus {
  if (!Number.isInteger(index) || index < 0 || index >= CAMPAIGN.length) return 'locked';
  const count = checkInTotal(progress);
  return index < count ? 'stamped' : index === count ? 'ready' : 'locked';
}
export function stampStage(progress: Progress, index: number): Progress {
  if (checkInStatus(progress, index) !== 'ready') return progress;
  return index + 1 === CAMPAIGN.length
    ? { next: index, cleared: true, look: progress.look, ...(progress.habit ? { habit: progress.habit } : {}) }
    : { ...progress, next: index + 1 };
}
