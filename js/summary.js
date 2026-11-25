/* 工作台 · 首页摘要：六个模块的关键数字（全部实时计算，不落库） */

import { store } from './store.js';
import { today, weekRange, inRange, weekStartDate, addDays, hoursText, parseYMD } from './util.js';

/** 连续训练周数：本周没练则从上周开始数 */
export function weekStreak(workouts) {
  if (!workouts.length) return 0;
  const has = (base) => {
    const { start, end } = weekRange(base);
    return workouts.some(w => inRange(w.date, start, end));
  };
  let cursor = new Date();
  if (!has(cursor)) {
    cursor = parseYMD(addDays(today(), -7));
    if (!has(cursor)) return 0;
  }
  let n = 0;
  for (let i = 0; i < 60; i++) {
    if (!has(cursor)) break;
    n++;
    const { start } = weekRange(cursor);
    cursor = parseYMD(addDays(start, -1));
  }
  return n;
}

export function getSummary() {
  const t = today();
  const { start: ws, end: we } = weekRange();

  /* 自媒体 */
  const published = store.list('publishStats').filter(x => inRange(x.date, ws, we)).length;
  const drafts = store.list('contents').filter(c => c.status !== 'published').length;
  const media = {
    title: '自媒体',
    href: '#/media',
    main: published ? `本周发布 ${published} 条` : '本周还没发',
    sub: drafts ? `草稿 ${drafts} 条` : '没有待做的选题',
    value: published,
    empty: !published && !drafts && !store.list('contents').length,
  };

  /* 开发工作 */
  const projects = store.list('projects').filter(p => !p.archived);
  const active = projects.filter(p => p.status === 'active').length;
  const logToday = store.list('devLogs').some(l => l.date === t);
  const dev = {
    title: '开发工作',
    href: '#/dev',
    main: active ? `进行中 ${active} 个项目` : '没有进行中的项目',
    sub: logToday ? '今日日志已写' : '今日日志还没写',
    value: active,
    empty: !projects.length && !logToday && !store.list('tasks').length,
  };

  /* 咨询工作 */
  const sessions = store.list('sessions').filter(s => inRange(s.date, ws, we)).length;
  const followUps = store.list('clients').filter(c => !c.archived && c.nextFollowUp && c.nextFollowUp <= t).length;
  const consult = {
    title: '咨询工作',
    href: '#/consult',
    main: sessions ? `本周 ${sessions} 场` : '本周还没有咨询',
    sub: followUps ? `待跟进 ${followUps} 位客户` : '没有待跟进',
    value: sessions,
    empty: !sessions && !store.list('clients').length,
  };

  /* 健身计划 */
  const workouts = store.list('workouts').filter(w => w.completed);
  const weekDone = workouts.filter(w => inRange(w.date, ws, we)).length;
  const target = 3;
  const streak = weekStreak(workouts);
  const fitness = {
    title: '健身计划',
    href: '#/fitness',
    main: weekDone ? `本周 ${weekDone}/${target} 次` : '本周还没练',
    sub: streak > 1 ? `连续 ${streak} 周` : '今天动一动吗',
    value: weekDone,
    empty: !workouts.length,
  };

  /* 饮食计划 */
  const types = new Set(store.list('meals').filter(m => m.date === t && (m.items || []).length).map(m => m.type));
  const diet = {
    title: '饮食计划',
    href: '#/diet',
    main: types.size ? `今日记录 ${types.size}/4 餐` : '今天还没记',
    sub: types.size >= 4 ? '三餐都记全了' : `还差 ${4 - types.size} 餐`,
    value: types.size,
    empty: !types.size && !store.list('meals').length,
  };

  /* 游戏娱乐 */
  const hours = store.list('playLogs').filter(l => inRange(l.date, ws, we)).reduce((a, b) => a + (Number(b.hours) || 0), 0);
  const want = store.list('games').filter(g => g.status === 'want').length;
  const play = {
    title: '游戏娱乐',
    href: '#/play',
    main: hours ? `本周 ${hoursText(hours)}` : '本周还没玩',
    sub: want ? `想玩 ${want} 款` : '清单是空的',
    value: hours,
    empty: !hours && !want,
  };

  return { media, dev, consult, fitness, diet, play };
}
