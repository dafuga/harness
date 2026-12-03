/*
 * The icons, chips and tab bar of the approved Reminders design (RemindersDesktop.html and
 * RemindersPhone.html at a2455814), cut down to one chip and one reminder: the build of run
 * WL11T6 passed 16 of 16 with a clock for the tick, no chip icon, one colour for every tag and
 * a phone tab bar without icons or badges. The token values are the Hub's light theme, the one
 * the tester renders a built part in: a design drawn on other values is another look.
 */
const tokens = `:root { --hx-color-primary: #755200; --hx-color-info: #1b5a99; --hx-color-error: #ad1f28;
--hx-color-surface: #ffffff; --hx-color-border-strong: #a9b1bb;
--hx-color-primary-tint: color-mix(in srgb, var(--hx-color-primary) 22%, transparent);
--hx-color-info-soft: color-mix(in srgb, var(--hx-color-info) 14%, transparent); }
body { margin: 0; font: 13px/18px sans-serif; background: #f2efe3; color: #0d1a26; }
svg { width: 16px; height: 16px; fill: none; stroke: #33414f; stroke-width: 1.5; }
.chip { display: inline-flex; gap: 6px; align-items: center; height: 30px; padding: 0 12px;
box-sizing: border-box; width: 160px; color: #33414f;
border: 1px solid #a9b1bb; border-radius: 15px; background: var(--hx-color-primary-tint); }
.row { display: flex; gap: 12px; align-items: center; width: 360px; padding: 12px; }
.rt { flex: 1; }
.tag { display: inline-block; padding: 0 6px; border: 1px solid #a9b1bb; border-radius: 4px; }
.due { background: var(--hx-color-primary-tint); }
.today { background: var(--hx-color-info-soft); }
.ib { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center;
border: 1px solid var(--hx-color-border-strong); background: var(--hx-color-surface); }`;

export const icons = {
	monitor:
		'<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/></svg>',
	tick: '<svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>',
	clock: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5.2V8l2 1.4"/></svg>',
	bars: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="3.5" height="14" rx="1"/><rect x="10" y="5" width="3.5" height="9" rx="1"/><rect x="16.5" y="5" width="3.5" height="11" rx="1"/></svg>'
};

const reminder = `<span class="chip">${icons.monitor}<span>Laptop overloaded</span></span>
<div class="row"><div class="rt"><div>Run the weekly approvals</div>
<span class="tag due">Due now</span> <span class="tag today">Today 18:00</span></div>
<span class="ib">${icons.tick}</span><span class="ib">${icons.clock}</span></div>`;

const board = (size: string, style: string, body: string) =>
	`<!doctype html><html><head><meta name="artboard-size" content="${size}" />
<style>${tokens}${style}</style></head><body>${body}</body></html>`;

/** Desktop: a card (e1) with the chip, the reminder, its two tags and its two icon buttons. */
export const reminderArtboard = board('800x600', '', `<section>${reminder}</section>`);

/** Phone: a badge of 3 over the card, and a tab bar whose Tasks tab has an icon and a badge of 3. */
export const reminderPhone = board(
	'390x844',
	`.tabs { position: absolute; inset: auto 0 0 0; height: 56px; display: flex; gap: 24px; }
.badge { padding: 0 4px; border-radius: 8px; background: var(--hx-color-error); }`,
	`<section><span class="badge">3</span>${reminder}</section>
<nav class="tabs"><div>${icons.bars}<span class="badge">3</span><span>Tasks</span></div></nav>`
);

/** The sheet the shared look fixture plans: one section cropped at the card. */
export const reminderSheet = {
	...{ desktop: reminderArtboard, phone: reminderPhone },
	visual: [
		{ name: 'HubListDetailPage', elementIds: [] },
		{ name: 'Reminder card', elementIds: ['e1'] }
	],
	...{ main: ['Reminder card'], shared: [] as string[][] }
};
