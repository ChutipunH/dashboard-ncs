import { esc } from './format.js';

export class SafeHtml {
  #markup;
  constructor(markup) { this.#markup = String(markup); }
  toString() { return this.#markup; }
}

// Trusted static markup only (e.g. icons) — must never receive data values.
export const raw = (str) => new SafeHtml(str);

function render(v) {
  if (v instanceof SafeHtml) return v.toString();
  if (Array.isArray(v)) return v.map(render).join('');
  if (v === null || v === undefined || v === false) return '';
  return esc(v);
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return new SafeHtml(out);
}
