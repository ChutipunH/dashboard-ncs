// แผนงาน: what is behind the timeline page. Only dates that are in Excel: nothing is forecast, so the
// bars stop at today and the future holds the target date alone (owner, 2026-12-28). Days are whole
// numbers counted in UTC, so no timezone can shift a date.
import { itemsOf, isPowered, jobStage } from './rules.js';

const DAY = 86400000;
export const toDay = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY : null;
};
const toDate = (n) => new Date(n * DAY);
export const toIso = (n) => toDate(n).toISOString().slice(0, 10);
export const monday = (n) => n - ((toDate(n).getUTCDay() + 6) % 7);

export const PLAN_STEPS = ['ออกใบแจ้งหนี้', 'ชำระเงิน', 'ก่อสร้าง'];

// jobs not yet powered -> { id, name, job, bars, target, first, delay, status, label }
// bars: { step, kind: done|doing, from, to } (to = the day after it ends). Construction starts at full
// payment (owner, 2026-12-28); Excel has no start date of its own.
export function buildBranches(jobs, today) {
  const T = toDay(today), branches = [], warnings = [];
  for (const job of jobs) {
    const warn = (text) => warnings.push({ name: job.branchName, text });
    const ref = toDay(job.refDate), target = toDay(job.targetDate);
    if (ref === null || target === null) { warn(`ไม่มี${ref === null ? 'วันที่ได้รับหนังสือ' : 'กำหนดจ่ายไฟ'} จึงไม่แสดงในตาราง`); continue; }
    const stage = jobStage(job, today).step;
    if (stage === 'unknown') { warn('ไม่ทราบสถานะการชำระเงิน จึงไม่แสดงในตาราง'); continue; }
    if (isPowered(job)) warn('จ่ายไฟแล้วแต่ไม่มีวันที่จ่ายไฟจริง จึงนับว่ายังไม่จ่ายไฟ');

    const items = itemsOf(job).filter((it) => it.key !== 'extra');
    const last = (k) => toDay(items.map((it) => it[k]).filter((v) => toDay(v) !== null).sort().at(-1));
    const isPaid = stage === 'power' || stage === 'powered';
    const billed = stage !== 'invoice' ? last('inv') : null;
    const paid = isPaid ? last('pay') : null;
    if (stage !== 'invoice' && billed === null) warn('ออกใบแจ้งหนี้แล้วแต่ไม่มีวันที่ แถบจึงยังไม่ต่อไปขั้นถัดไป');
    if (isPaid && paid === null) warn('ชำระครบแล้วแต่ไม่มีวันที่ชำระ แถบจึงยังไม่ต่อไปขั้นถัดไป');

    // each step runs from one date to the next; the first one without an end is where the job is now
    const dates = [ref, billed, paid];
    const known = dates.includes(null) ? dates.slice(0, dates.indexOf(null)) : dates;
    if (known.some((d, i) => i && d < known[i - 1])) warn('วันที่ได้รับหนังสือ ออกใบแจ้งหนี้ และชำระเงิน ไม่เรียงตามลำดับ');
    if (known.some((d) => d > T)) warn('มีวันที่ดำเนินการอยู่ในอนาคต');
    const bars = known.map((from, i) => {
      const open = i === known.length - 1;
      return { step: i + 1, kind: open ? 'doing' : 'done', from, to: Math.min(open ? Infinity : known[i + 1], T + 1) };
    }).filter((b) => b.to > b.from);

    const first = toDay(job.firstTargetDate) ?? target;
    const delay = Math.max(target, T) - first; // past its date and still not powered: late up to today
    const moved = target > first ? `เลื่อนช้าลง ${target - first} วัน` : target < first ? `เลื่อนเร็วขึ้น ${first - target} วัน` : '';
    const label = [target < T ? `เลยกำหนด ${T - target} วัน` : target === T ? 'ถึงกำหนดวันนี้' : `อีก ${target - T} วัน`, moved].filter(Boolean).join(' · ');
    branches.push({ id: job.id, name: job.branchName, job, bars, target, first, delay, status: delay > 0 ? 'late' : 'ontrack', label });
  }
  return { branches, warnings };
}

// the time columns: { from, to } in day numbers. A month or week view covers every branch given;
// a day view is the 28 days from dayStart.
export function buildColumns(view, branches, dayStart, today) {
  const cols = [];
  if (view === 'day') {
    for (let d = dayStart; d < dayStart + 28; d++) cols.push({ from: d, to: d });
    return cols;
  }
  if (!branches.length) return cols;
  const all = [toDay(today), ...branches.flatMap((b) => [...b.bars.map((x) => x.from), b.target, b.first])];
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
