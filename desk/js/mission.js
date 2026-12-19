// The daily fixed-time mission: the order of stages, presets, and which method each one comes from.
import * as store from './store.js';
import { studyDay } from './lib.js';
import { topicOf } from './playbook.js';

export const STAGES = [
  { id: 'breath', name: '箱式呼吸', en: 'Box breathing', method: '海豹 1・校準大腦', why: '4-4-4-4 把去甲腎上腺素調到「清醒但不焦慮」。', icon: 'square' },
  { id: 'rehearse', name: '神經預演', en: 'Neural rehearsal', method: '海豹 4・預演過程', why: '閉眼用第一人稱走一遍今天的訓練，包括會遇到的障礙與對策。', icon: 'eye' },
  { id: 'kim', name: '金氏遊戲・觀察', en: "Kim's game", method: '海豹 3・觀察與分組', why: '看（或聽）一則校園公告 60 秒，用分組法記住細節。', icon: 'grid' },
  { id: 'drill', name: 'Pattern Drill', en: 'Pattern drill', method: 'FSI 核心・海豹 2 噪音', why: '外師給提示、3 秒內開口：替換、轉換、回應、擴展。', icon: 'bolt' },
  { id: 'kimrecall', name: '金氏遊戲・回報', en: 'Debrief', method: '海豹 3・延遲回報', why: '隔了一整段 Drill 才回報細節，越具體越好。', icon: 'grid', follows: 'kim' },
  { id: 'read', name: '大聲朗讀＋跟讀', en: 'Read aloud', method: 'FSI 第 2 段', why: '不翻譯、不查字典，讓嘴巴習慣產出；再做 Listen and Repeat。', icon: 'book' },
  { id: 'coach', name: '外師課', en: 'Instructor', method: 'FSI 第 3 段・一對六', why: '跟 AI 外師（和 5 位同學）自由輸出：說錯沒關係，重點是不翻譯。', icon: 'users' },
  { id: 'feynman', name: '回講', en: 'Back-brief', method: '海豹 6・費曼技巧', why: '用自己的話講一遍今天的考點，講不清楚的就是還沒懂的。', icon: 'mic' },
  { id: 'palace', name: '記憶宮殿', en: 'Memory palace', method: '海豹 5・空間編碼', why: '把今天的句型放進家裡的位置，睡前走一遍。', icon: 'home' },
];
export const NIGHT = { id: 'night', name: '睡前主動回憶', en: 'Bedtime recall', method: '海豹 7・睡眠鞏固', why: '睡前閉眼回想，接著不看螢幕直接睡，讓睡眠把它搬進長期記憶。', icon: 'moon' };

export const PRESETS = {
  lite: { name: '精簡', plan: { breath: 2, rehearse: 1, kim: 0, drill: 10, read: 5, coach: 5, feynman: 2, palace: 0 } },
  std: { name: '標準', plan: { breath: 4, rehearse: 2, kim: 1, drill: 10, read: 8, coach: 10, feynman: 3, palace: 3 } },
  full: { name: '衝刺', plan: { breath: 5, rehearse: 3, kim: 1, drill: 20, read: 10, coach: 20, feynman: 5, palace: 5 } },
};
export const KIM_RECALL_MIN = 2;

/** Today's stages in order, each with its minutes. */
export function todayStages() {
  const plan = store.settings().plan;
  const out = [];
  for (const s of STAGES) {
    const min = s.follows ? (plan[s.follows] > 0 ? KIM_RECALL_MIN : 0) : plan[s.id] || 0;
    if (min > 0) out.push({ ...s, min });
  }
  return out;
}
export const totalMin = () => todayStages().reduce((a, s) => a + s.min, 0);
export const todayTopic = () => store.peekDay().topic || topicOf(studyDay());
export function nextStage() {
  const done = store.peekDay().done || {};
  return todayStages().find(s => !done[s.id]) || null;
}
