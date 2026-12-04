/*
 * The icons of four approved designs whose built parts a person saw were wrong, each cut down to
 * its row: the done step of the plan detail dialog (run 9WEnUD, a green tick in a circle, 18px),
 * the address field of the private browser viewer (run kB7whP, a muted grey lock, 14px) and the
 * Projects row of the account menu (run 8DVA9o, a gold folder on a beige rounded tile, and a
 * muted chevron). Each contract held the icon's outline and markup only, so each was built in
 * the colour of the text beside it, the step's tick smaller and the folder with no tile.
 */
export const marks = {
	done: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="9" r="7.5"/><path d="M5.5 9.2l2.4 2.4 4.6-5"/></svg>',
	lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
	folder:
		'<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
	chevron: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>'
};

/** The colours the designs draw with, as a person sees them on white. */
export const seen = {
	...{ green: 'rgb(31,122,77)', muted: 'rgb(91,102,115)', gold: 'rgb(117,82,0)' },
	...{ beige: 'rgb(242,239,227)', ink: 'rgb(26,35,48)' }
};

const style = `:root { --greent: #1f7a4d; --muted: #5b6673; --gold: #755200; --bg: #f2efe3; --text: #1a2330; }
body { margin: 0; font: 14px/20px sans-serif; color: var(--text); background: #fff; }
.row { display: flex; align-items: center; gap: 10px; width: 630px; height: 44px; padding: 12px 14px;
box-sizing: border-box; border: 1px solid #cfd6e0; border-radius: 8px; }
.done svg { color: var(--greent); flex: none; }
.addr { display: flex; align-items: center; gap: 8px; width: 400px; height: 34px; }
.addr svg { width: 14px; height: 14px; color: var(--muted); fill: none; stroke: currentColor; stroke-width: 2; }
.menu { display: flex; align-items: center; gap: 14px; width: 367px; padding: 12px; box-sizing: border-box;
color: var(--text); text-decoration: none; }
.menu-ic { width: 34px; height: 34px; border-radius: 8px; background: var(--bg); display: flex;
align-items: center; justify-content: center; color: var(--gold); flex: none; }
.menu-ic svg { width: 18px; height: 18px; stroke: currentColor; fill: none; stroke-width: 1.8; }
.menu-label { flex: 1; }
.menu > svg { width: 16px; height: 16px; color: var(--muted); stroke: currentColor; fill: none; stroke-width: 2; }`;

/**
 * The artboard: the step (e1, its tick e2), the address field (e6, its lock e7) and the menu row
 * (e11, its tile e12 around the folder e13, its label e15 and its chevron e16).
 */
export const iconArtboard = `<!doctype html><html><head><meta name="artboard-size" content="800x600" />
<style>${style}</style></head><body>
<div class="row done">${marks.done}<span>Step title</span></div>
<div class="addr">${marks.lock}<a href="#">https://example.test/log-in</a></div>
<a class="menu" href="#"><span class="menu-ic">${marks.folder}</span><span class="menu-label">Projects</span>${marks.chevron}</a>
</body></html>`;

const drawn = 'fill:none;stroke:currentColor;stroke-width:1.8';
const folder = (size: number) =>
	marks.folder.replace('<svg', `<svg style="width:${size}px;height:${size}px;${drawn}"`);

/** The menu row built as designed: the folder gold, 18px, alone on its beige rounded tile. */
export const builtRight = `<a style="display:flex;gap:14px;color:#1a2330"><span style="width:34px;height:34px;border-radius:8px;background:#f2efe3;display:flex;align-items:center;justify-content:center;color:#755200">${folder(18)}</span><span>Projects</span></a>`;

/** The menu row as it was built: a bare folder in the colour of the label, and smaller. */
export const builtBare = `<a style="display:flex;gap:14px;color:#1a2330">${folder(14)}<span>Projects</span></a>`;
