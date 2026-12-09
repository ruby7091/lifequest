/* Pure calendar logic, shared by the browser and synthetic-data tests. */
(function (root) {
  'use strict';
  const levelValues = [2, 1, 0, -1, -2, -3];
  const defaults = () => [
    { keywords: '备课,工作,会议,meeting', cat: 0, level: -2 },
    { keywords: '学习,阅读,speakout,study', cat: 1, level: -1 },
    { keywords: '休息,冥想,散步,rest', cat: 2, level: 1 }
  ];
  const validRule = r => r && typeof r.keywords === 'string' && r.keywords.length <= 300 &&
    Number.isInteger(r.cat) && r.cat >= 0 && r.cat < 7 && levelValues.includes(r.level);
  function migrate(s) {
    const c = s.calendar && typeof s.calendar === 'object' ? s.calendar : {};
    // Explicit whitelist: tokens and downloaded event snapshots never enter persisted state.
    s.calendar = {
      selected: Array.isArray(c.selected) ? c.selected.filter(x => typeof x === 'string') : [],
      rules: Array.isArray(c.rules) ? c.rules.filter(validRule).slice(0, 30) : defaults(),
      imported: Array.isArray(c.imported) ? [...new Set(c.imported.filter(x => typeof x === 'string'))] : []
    };
    for (const t of s.tasks || []) {
      if (typeof t.calendarKey === 'string' && !s.calendar.imported.includes(t.calendarKey)) s.calendar.imported.push(t.calendarKey);
    }
    for (const l of s.log || []) {
      if (typeof l.calendarKey === 'string' && !s.calendar.imported.includes(l.calendarKey)) s.calendar.imported.push(l.calendarKey);
    }
    return s;
  }
  const dayKey = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  function bounds(now = new Date()) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate()+1);
    return { start: +start, end: +end, day: dayKey(start) };
  }
  function occurrenceKey(calendarId, e) {
    const origin = e.originalStartTime;
    // Original start remains stable when a recurring instance is rescheduled.
    const occurrence = origin && (origin.dateTime || origin.date) || '';
    const instant = occurrence.includes('T') && Number.isFinite(Date.parse(occurrence)) ? new Date(occurrence).toISOString() : occurrence;
    return JSON.stringify([calendarId, e.recurringEventId || e.id, instant]);
  }
  function normalize(calendarId, e, now = new Date()) {
    if (!e || e.status === 'cancelled' || typeof e.id !== 'string' || !e.start || !e.end) return null;
    const b = bounds(now), allDay = !!e.start.date;
    const parse = p => p.date ? +new Date(p.date+'T00:00:00') : Date.parse(p.dateTime);
    const start = parse(e.start), end = parse(e.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end <= b.start || start >= b.end) return null;
    return { key: occurrenceKey(calendarId,e), calendarId, title: String(e.summary || '未命名日程'),
      start, end, allDay, day: b.day, minutes: allDay ? 0 : Math.round((Math.min(end,b.end)-Math.max(start,b.start))/60000) };
  }
  function classify(e, rules) {
    const title = e.title.toLocaleLowerCase();
    const match = rules.find(r => validRule(r) && r.keywords.split(/[,，]/).some(k => k.trim() && title.includes(k.trim().toLocaleLowerCase())));
    return match ? { cat: match.cat, energyLevel: match.level } : { cat: 6, energyLevel: 0 };
  }
  const compare = (a,b) => (a.allDay ? 0 : 1)-(b.allDay ? 0 : 1) || a.start-b.start || a.key.localeCompare(b.key);
  function normalizeAll(groups, now = new Date()) {
    const unique = new Map();
    for (const {calendarId, items} of groups) for (const item of items) {
      const e = normalize(calendarId,item,now); if (e) unique.set(e.key,e);
    }
    return [...unique.values()].sort(compare);
  }
  function plan(tasks, events, imported, rules, isDone, now = new Date(), classifyEvent = classify) {
    const b = bounds(now), result = [], taskKeys = new Set(tasks.map(t=>t.calendarKey).filter(Boolean));
    for (const t of tasks) {
      if (isDone(t) || (t.calendarKey && t.scheduledDay !== b.day)) continue;
      result.push({ ...t, order: Number.isFinite(t.scheduledStart) ? Math.max(b.start,t.scheduledStart) : Infinity });
    }
    for (const e of events) {
      if (e.day !== b.day || taskKeys.has(e.key) || imported.includes(e.key)) continue;
      result.push({ name:e.title, ...classifyEvent(e,rules), energyMode:'auto', minutes:e.minutes,
        order:e.allDay ? Infinity : Math.max(b.start,e.start), calendarKey:e.key });
    }
    // Unscheduled tasks and all-day events follow timed activities; stable order within ties.
    return result.sort((a,b)=>a.order-b.order);
  }
  const api = { defaults, validRule, migrate, bounds, occurrenceKey, normalize, normalizeAll, classify, plan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LifeCalendar = api;
})(globalThis);
