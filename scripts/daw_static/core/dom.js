// DOM の小さな補助
export const $ = s => document.querySelector(s);
export const h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else e[k] = v; } e.append(...kids.filter(x => x != null)); return e; };
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const textInput = el => el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !['range', 'checkbox', 'color'].includes(el.type));
export const inField = el => /INPUT|SELECT|TEXTAREA/.test(el?.tagName || '');
