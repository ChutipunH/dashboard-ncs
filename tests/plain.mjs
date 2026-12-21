// card markup with the running-number wrappers taken off, so a test can read the figure as text
export const plain = (s) => String(s).replace(/<span class="tick"[^>]*>([^<]*)<\/span>/g, '$1');
