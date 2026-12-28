// แผนงาน: the schedule behind the timeline page (ported from the owner's prototype). Days are whole
// numbers counted in UTC, so no timezone can shift a date.
// - steps run one after another, in calendar days
// - a step is finished only by its actual end date, never because its planned end has passed
// - a late step pushes the ones after it and the power-on day; planned durations are kept
import { itemsOf, isPowered, jobStage } from './rules.js';

const DAY = 86400000;
export const toDay = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY : null;
};
const toDate = (n) => new Date(n * DAY);
export const toIso = (n) => toDate(n).toISOString().slice(0, 10);
export const monday = (n) => n - ((toDate(n).getUTCDay() + 6) % 7);

// the last step is always the power-on day
export const PLAN_STEPS = ['ออกใบแจ้งหนี้', 'ชำระเงิน', 'ก่อสร้าง', 'จ่ายไฟ'];
// Excel holds a planned date for power-on only; the steps before it get this standard plan (the same
// 15 days after which ติดตามงาน says ควรเร่ง)
export const STANDARD_DAYS = 15;

// jobs not yet powered -> one row per job and step:
// [id, step, planStart, planEnd, actualStart, actualEnd, forecastEnd]
export function planRows(jobs, today) {
  const rows = [], warnings = [];
  for (const job of jobs) {
    const warn = (text) => warnings.push({ name: job.branchName, text });
    const ref = toDay(job.refDate), target = toDay(job.targetDate);
    if (ref === null || target === null) { warn(`ไม่มี${ref === null ? 'วันที่ได้รับหนังสือ' : 'กำหนดจ่ายไฟ'} จึงไม่แสดงในตาราง`); continue; }
    const stage = jobStage(job, today).step;
    if (stage === 'unknown') { warn('ไม่ทราบสถานะการชำระเงิน จึงไม่แสดงในตาราง'); continue; }
    if (isPowered(job)) warn('จ่ายไฟแล้วแต่ไม่มีวันที่จ่ายไฟจริง จึงนับว่ายังไม่เสร็จ');
    // the steps are planned towards the first target date, or towards today's one if it was brought forward
    const first = toDay(job.firstTargetDate) ?? target;
    const goal = Math.min(first, target);
    // a target too close for the standard plan shares the days out instead
    const d = Math.min(STANDARD_DAYS, Math.floor((goal - ref - 2) / 2));
    if (d < 1) { warn('กำหนดจ่ายไฟอยู่ก่อนหรือชิดวันที่ได้รับหนังสือเกินไป จึงไม่แสดงในตาราง'); continue; }
    if (d < STANDARD_DAYS) warn(`กำหนดจ่ายไฟกระชั้น แผนออกใบแจ้งหนี้และชำระเงินจึงเหลือขั้นละ ${d} วัน`);

    const items = itemsOf(job).filter((it) => it.key !== 'extra');
    const last = (k) => items.map((it) => it[k]).filter((v) => toDay(v) !== null).sort().at(-1) ?? '';
    const isPaid = stage === 'power' || stage === 'powered';
    const billed = stage !== 'invoice' ? last('inv') : '';
    const paid = isPaid ? last('pay') : '';
    if (stage !== 'invoice' && !billed) warn('ออกใบแจ้งหนี้แล้วแต่ไม่มีวันที่ จึงนับว่ายังไม่เสร็จ');
    if (isPaid && !paid) warn('ชำระครบแล้วแต่ไม่มีวันที่ชำระ จึงนับว่ายังไม่เสร็จ');

    const iso = (n) => toIso(ref + n);
    rows.push(
      [job.id, 1, iso(0), iso(d), job.refDate, billed, ''],
      [job.id, 2, iso(d + 1), iso(2 * d), billed, paid, ''],
      // construction waits for full payment (owner, 2026-12-28); Excel has no start date of its own
      [job.id, 3, iso(2 * d + 1), toIso(goal - 1), paid, '', ''],
      [job.id, 4, toIso(first), toIso(first), '', '', first === target ? '' : job.targetDate],
    );
  }
  return { rows, warnings };
}

export function buildBranches(rows, { steps: names, today, nameOf = (id) => id }) {
  const T = toDay(today);
  const warnings = [], map = new Map();
  for (const [id, step, ps, pe, as, ae, fe] of rows) {
    const r = { step, planStart: toDay(ps), planEnd: toDay(pe), actualStart: toDay(as), actualEnd: toDay(ae), forecastEnd: toDay(fe) };
    const warn = (text) => warnings.push({ name: nameOf(id), text: `ขั้น ${step} (${names[step - 1] || 'ไม่รู้จัก'}): ${text}` });
    if (!map.has(id)) map.set(id, []);
    if (!names[step - 1] || r.planStart === null || r.planEnd === null || r.planEnd < r.planStart) { warn('ขั้นตอนหรือวันที่แผนไม่ถูกต้อง'); continue; }
    if (r.actualEnd !== null && r.actualStart === null) warn('มีวันเสร็จจริงแต่ไม่มีวันเริ่มจริง');
    if (r.actualEnd !== null && r.actualStart !== null && r.actualEnd < r.actualStart) warn('วันเสร็จจริงอยู่ก่อนวันเริ่มจริง');
    if (r.actualEnd > T || r.actualStart > T) warn('วันที่จริงอยู่ในอนาคต');
    map.get(id).push(r);
  }

  const branches = [];
  for (const [id, steps] of map) {
    const name = nameOf(id);
    steps.sort((a, b) => a.step - b.step);
    if (steps.length !== names.length || steps.some((s, i) => s.step !== i + 1)) {
      warnings.push({ name, text: 'ขั้นตอนไม่ครบหรือซ้ำ จึงไม่แสดงในตาราง' });
      continue;
    }
    let prevEnd = -Infinity;
    for (const s of steps) {
      if (s.actualEnd !== null) {
        s.start = s.actualStart ?? s.actualEnd;
        s.end = s.actualEnd;
      } else {
        // not before its planned start, unless a new date was given for it
        s.start = s.actualStart ?? Math.max(s.forecastEnd === null ? s.planStart : -Infinity, prevEnd + 1, T);
        s.end = Math.max(s.forecastEnd ?? s.start + (s.planEnd - s.planStart), s.start, T);
      }
      prevEnd = Math.max(prevEnd, s.end);
    }
    const last = steps.at(-1);
    if (last.actualEnd === null) last.start = last.end;
    const energized = last.actualEnd !== null;
    const delay = last.end - last.planEnd;
    const started = steps.some((s) => s.actualStart !== null || s.actualEnd !== null);
    const status = energized ? 'energized' : delay > 0 ? 'late' : started ? 'ontrack' : 'notstarted';
    const diff = delay > 0 ? `ช้า ${delay} วัน` : delay < 0 ? `เร็วกว่าแผน ${-delay} วัน` : '';
    const label = energized ? `จ่ายไฟแล้ว${diff ? ` (${diff})` : ''}` : diff || (started ? 'ตามแผน' : 'ยังไม่เริ่ม');
    branches.push({ id, name, steps, work: steps.slice(0, -1), energize: last.end, baseline: last.planEnd, delay, status, label });
  }
  return { branches, warnings };
}

// the time columns: { from, to } in day numbers. A month or week view covers every branch given;
// a day view is the 28 days from dayStart.
export function buildColumns(view, branches, dayStart) {
  const cols = [];
  if (view === 'day') {
    for (let d = dayStart; d < dayStart + 28; d++) cols.push({ from: d, to: d });
    return cols;
  }
  const all = branches.flatMap((b) => b.steps.flatMap((s) => [s.start, s.end, s.planStart, s.planEnd]));
  if (!all.length) return cols;
  // a little room after the last day for its power-on mark
  const min = Math.min(...all), max = Math.max(...all) + (view === 'week' ? 6 : 8);
  if (view === 'week') {
    for (let d = monday(min); d <= max; d += 7) cols.push({ from: d, to: d + 6 });
    return cols;
  }
  const y = toDate(min).getUTCFullYear();
  for (let m = toDate(min).getUTCMonth(); Date.UTC(y, m, 1) / DAY <= max; m++) cols.push({ from: Date.UTC(y, m, 1) / DAY, to: Date.UTC(y, m + 1, 0) / DAY });
  return cols;
}

// where a day starts on the time axis, 0 to 1 across the columns (months keep equal widths)
export function placeOf(cols, day) {
  if (day <= cols[0].from) return 0;
  const i = cols.findIndex((c) => day <= c.to);
  if (i < 0) return 1;
  return (i + (day - cols[i].from) / (cols[i].to - cols[i].from + 1)) / cols.length;
}

// one bar per step before power-on: { step, kind: done|doing|plan, from, to } (to = the day after it ends),
// coloured by the dates alone. A step that starts the day the one before ended takes over from that day.
export function barsOf(b) {
  const bars = [];
  b.work.forEach((s, i) => {
    const next = b.work[i + 1];
    const from = Math.max(s.start, bars.at(-1)?.to ?? -Infinity);
    const to = next && next.start > from && next.start <= s.end ? next.start : s.end + 1;
    if (to > from) bars.push({ step: s.step, kind: s.actualEnd !== null ? 'done' : s.actualStart !== null ? 'doing' : 'plan', from, to });
  });
  return bars;
}
