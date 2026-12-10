// What the text-fit scan looks for on one page (used by scripts/check-text-fits.mjs; proven by scripts/e2e/text-fits-selftest.mjs).
// Runs inside the browser page, so it must not use anything from outside this function.
export const FIND = () => {
  const out = [];
  // For screen readers only (Tailwind "sr-only"): a 1 px box that nobody sees, so its text cannot be "cut". Skipped only while it really is
  // that 1 px box: the same class shown again (e.g. "sr-only sm:not-sr-only" on a wider screen) is still checked.
  const srOnly = (el) => { const h = el.closest(".sr-only"); if (!h) return false; const r = h.getBoundingClientRect(); return r.width <= 1.5 && r.height <= 1.5; };
  const vis = (el) => { const d = el.closest("details:not([open])"); if (d && !el.closest("summary")) return false; if (srOnly(el)) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  // Shortened on purpose: the owner chose to keep long titles on one line ending with "…" (calendar day squares, 10 Dec 2026; the full
  // title is in the side panel). Accepted only with the mark data-short="by-design" AND a real "…": a marked text that is simply cut is still reported.
  const shortOk = (el) => { const m = el.closest('[data-short="by-design"]'); if (!m) return false; const s = getComputedStyle(m); return s.textOverflow === "ellipsis" && s.overflowX === "hidden" && s.whiteSpace === "nowrap"; };
  const label = (el) => `${el.tagName.toLowerCase()}${el.getAttribute("aria-label") ? `[${el.getAttribute("aria-label")}]` : ""}`;
  const canvas = document.createElement("canvas").getContext("2d");
  // 1. fields whose text is cut
  for (const el of document.querySelectorAll("main input, main select, main textarea, body > div input")) {
    if (!vis(el) || ["checkbox", "radio", "hidden", "date", "time", "datetime-local", "month", "file"].includes(el.type)) continue;
    if (el.tagName === "TEXTAREA") { if (el.value && el.scrollHeight > el.clientHeight + 2) out.push(`TEXTAREA CUT ${label(el)} "${el.value.slice(0, 40)}" needs ${el.scrollHeight}px tall has ${el.clientHeight}px`); continue; }
    const s = getComputedStyle(el); canvas.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const text = el.tagName === "SELECT" ? el.options[el.selectedIndex]?.text ?? "" : el.value || el.placeholder || "";
    const room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - (el.tagName === "SELECT" ? 20 : 0);
    const w = canvas.measureText(text).width;
    if (text && w > room + 2) out.push(`FIELD CUT ${label(el)} "${text.slice(0, 50)}" needs ${Math.round(w)}px has ${Math.round(room)}px`);
  }
  // 1b. boxes (fields, buttons) pushed past the edge of the card they sit in
  const cardOf = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if ((s.borderLeftWidth !== "0px" && s.borderLeftStyle !== "none") || (s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent")) return e; } return null; };
  for (const el of document.querySelectorAll("main input, main select, main textarea, main button, main a")) {
    if (!vis(el) || el.type === "hidden") continue;
    const c = cardOf(el); if (!c) continue;
    const cs = getComputedStyle(c); if (/(auto|scroll)/.test(cs.overflowX)) continue;
    const r = el.getBoundingClientRect(), cr = c.getBoundingClientRect();
    if (r.right > cr.right + 1.5) out.push(`BOX PAST EDGE ${label(el)} "${(el.value || el.textContent || "").trim().slice(0, 30)}" by ${Math.round(r.right - cr.right)}px`);
  }
  // 2. text spilling out of the nearest box (border or background)
  const box = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if ((s.borderLeftWidth !== "0px" && s.borderLeftStyle !== "none") || (s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent") || /(auto|scroll|hidden)/.test(s.overflowX)) return e; } return null; };
  const walker = document.createTreeWalker(document.querySelector("main") ?? document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const txt = n.textContent.trim(); if (!txt) continue;
    const el = n.parentElement; if (!el || !vis(el) || shortOk(el)) continue;
    const b = box(el); if (!b) continue;
    const bs = getComputedStyle(b); if (/(auto|scroll)/.test(bs.overflowX) && b.scrollWidth > b.clientWidth) continue; // sideways-scroll tables are fine
    const range = document.createRange(); range.selectNodeContents(n);
    const br = b.getBoundingClientRect();
    for (const r of range.getClientRects()) {
      if (r.width === 0) continue;
      if (r.right > br.right + 1.5 || r.left < br.left - 1.5) {
        const key = txt.slice(0, 40); if (seen.has(key)) break; seen.add(key);
        out.push(`TEXT OUT "${txt.slice(0, 50)}" in <${b.tagName.toLowerCase()} class="${String(b.className).slice(0, 50)}"> by ${Math.round(Math.max(r.right - br.right, br.left - r.left))}px`);
        break;
      }
    }
    // clipped by overflow hidden without ellipsis
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === "hidden" && getComputedStyle(el).textOverflow !== "ellipsis" && !seen.has("c" + txt.slice(0, 40))) {
      seen.add("c" + txt.slice(0, 40)); out.push(`TEXT CLIPPED "${txt.slice(0, 50)}" in <${el.tagName.toLowerCase()}>`);
    }
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`PAGE WIDER THAN SCREEN ${document.documentElement.scrollWidth}/${innerWidth}`);
  return out;
};
