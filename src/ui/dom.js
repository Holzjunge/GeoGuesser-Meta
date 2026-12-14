// Small DOM helpers. Strings always become text nodes, never HTML.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function bar(pct, label) {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  const fill = h('span');
  fill.style.width = `${p}%`;
  return h('div', {
    class: 'bar',
    role: 'progressbar',
    'aria-label': label,
    'aria-valuemin': 0,
    'aria-valuemax': 100,
    'aria-valuenow': p,
  }, fill);
}

export const pctOf = (part, total) => (total > 0 ? (part / total) * 100 : 0);

// ISO code → German country name, anything else as-is.
export function answerLabel(value, countries) {
  return Object.hasOwn(countries, value) ? countries[value] : value;
}
