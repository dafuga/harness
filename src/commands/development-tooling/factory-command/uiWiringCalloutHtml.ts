// @harness-uid u_kw7hf3onif
import type {
	AnnotatedCallout,
	AnnotatedView,
	CalloutBox,
	PlanState,
	Responsibilities,
	StateThumbnail
} from './uiWiringViews.types';

function esc(text: string): string {
	return text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

export const CALLOUT_CSS = `
.views-group{margin:1.5rem 0 2.25rem}
.views-group h3{font-size:1.15rem;margin:0 0 .85rem;color:#182c3a}
.view-card{background:#fff;border:1px solid #d4dfe6;border-radius:.75rem;padding:1.15rem;margin-bottom:1.35rem}
.view-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem;margin-bottom:.85rem;font-size:.88rem;color:#425763}
.view-head strong{color:#182c3a;text-transform:capitalize}
.view-badge{background:#e4eef4;color:#182c3a;padding:.15rem .55rem;border-radius:999px;font-weight:600;font-size:.76rem}
.view-badge.amber{background:#fef3c7;color:#92400e;border:1px solid #f59e0b}
.callout-stack{display:grid;grid-template-columns:1fr;gap:1rem;align-items:start}
@media(min-width:1024px){.callout-stack{grid-template-columns:minmax(0,1fr) 360px}}
.callout-canvas{position:relative;width:100%;border:1px solid #cbd5e1;border-radius:.5rem;overflow:hidden;background:#f8fafc;line-height:0}
.callout-canvas.is-phone{max-width:440px}
.callout-canvas.is-tablet{max-width:860px}
.callout-canvas img{display:block;width:100%;height:auto}
.callout-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.factories-used{border:1px solid #d4dfe6;border-radius:.5rem;padding:.75rem;background:#f8fafc}
.factories-used h4{margin:0 0 .5rem;font-size:.86rem;text-transform:uppercase;letter-spacing:.05em;color:#182c3a}
.callout-legend{width:100%;border-collapse:collapse;font-size:.84rem}
.callout-legend th{text-align:left;font-size:.72rem;text-transform:uppercase;letter-spacing:.05em;color:#526675;border-bottom:1px solid #d4dfe6;padding:.4rem .45rem}
.callout-legend td{padding:.45rem .45rem;border-bottom:1px solid #eef2f6;vertical-align:middle;overflow-wrap:anywhere}
@media(min-width:640px){.callout-legend td:nth-child(2){white-space:nowrap}}
.num-pill{display:inline-flex;align-items:center;justify-content:center;min-width:1.5rem;height:1.5rem;padding:0 .35rem;border-radius:999px;background:#00746f;color:#fff;font-weight:700;font-size:.76rem}
.num-pill.amber{background:#d97706;color:#fff}
.status-chip{display:inline-block;padding:.1rem .45rem;border-radius:999px;font-size:.72rem;font-weight:700;background:#e4eef4;color:#182c3a}
.status-chip.new{background:#fef3c7;color:#92400e;border:1px solid #f59e0b}
.status-chip.shared{background:#d1fae5;color:#065f46}
.status-chip.local{background:#e0e7ff;color:#3730a3}
.legend-wrap{overflow-x:auto;max-width:100%}
.state-card{background:#fff;border:1px solid #d4dfe6;border-radius:.75em;padding:1em;display:flex;flex-direction:column;gap:.45rem}
.state-thumb{width:100%;height:auto;border-radius:.45rem;border:1px solid #d4dfe6;display:block}
`;

function clamp(val: number, min: number, max: number): number {
	return Math.min(Math.max(val, min), max);
}

function hitsBox(cx: number, cy: number, r: number, b: CalloutBox): boolean {
	const nx = clamp(cx, b.x, b.x + b.width);
	const ny = clamp(cy, b.y, b.y + b.height);
	return (cx - nx) ** 2 + (cy - ny) ** 2 < (r + 1) ** 2;
}

function candidatePositions(b: CalloutBox, r: number): Array<[number, number]> {
	const d1 = r + 7;
	const d2 = r * 2.8 + 10;
	const midX = b.x + b.width / 2;
	const midY = b.y + b.height / 2;
	return [
		[b.x - d1, midY], [b.x + b.width + d1, midY], [b.x + b.width - r, b.y - d1], [b.x + r, b.y + b.height + d1],
		[b.x + b.width - r, b.y + b.height + d1], [b.x + r, b.y - d1], [midX, b.y - d1],
		[midX, b.y + b.height + d1], [b.x + r, b.y - d2], [b.x + b.width + d2, midY],
		[b.x - d2, midY], [b.x + r, b.y + b.height + d2]
	];
}

function placeBadge(
	box: CalloutBox,
	allBoxes: CalloutBox[],
	placed: Array<{ cx: number; cy: number; r: number }>,
	bounds: { width: number; height: number }
): { cx: number; cy: number; r: number } {
	const r = Math.max(11, Math.min(15, Math.round(bounds.width / 92)));
	const inBounds = (cx: number, cy: number) =>
		cx - r >= 2 && cx + r <= bounds.width - 2 && cy - r >= 2 && cy + r <= bounds.height - 2;
	const hitsPlaced = (cx: number, cy: number) =>
		placed.some((p) => Math.hypot(cx - p.cx, cy - p.cy) < r + p.r + 3);
	const cands = candidatePositions(box, r).filter(([cx, cy]) => inBounds(cx, cy));
	const clean = cands.find(([cx, cy]) => !hitsPlaced(cx, cy) && !allBoxes.some((b) => hitsBox(cx, cy, r, b)));
	if (clean) return { cx: Math.round(clean[0]), cy: Math.round(clean[1]), r };
	const noOwn = cands.find(([cx, cy]) => !hitsPlaced(cx, cy) && !hitsBox(cx, cy, r, box));
	if (noOwn) return { cx: Math.round(noOwn[0]), cy: Math.round(noOwn[1]), r };
	const fb = cands[0] ?? [clamp(box.x - r - 6, r + 2, Math.max(r + 2, bounds.width - r - 2)), clamp(box.y - r - 6, r + 2, Math.max(r + 2, bounds.height - r - 2))];
	return { cx: Math.round(fb[0]), cy: Math.round(fb[1]), r };
}

type FactoryStatusLabel = 'New' | 'Shared' | 'Only here';
type FactoryMarker = { callout: AnnotatedCallout; num: number; factoryName: string; status: FactoryStatusLabel; isNew: boolean };

function statusFromFactory(fac: Responsibilities['factories'][number], missing: boolean): { factoryName: string; status: FactoryStatusLabel; isNew: boolean } {
	if (fac.status !== 'verified') return { factoryName: fac.name, status: 'New', isNew: missing };
	return { factoryName: fac.name, status: fac.multipleUses ? 'Shared' : 'Only here', isNew: false };
}

function resolveFactoryMarker(
	c: AnnotatedCallout,
	resp: Responsibilities | undefined,
	uniqueProps: Set<string>
): { factoryName: string; status: FactoryStatusLabel; isNew: boolean } | null {
	if (resp) {
		const ref = `${c.component}.${c.prop}`;
		const fac = resp.factories.find(
			(f) =>
				f.bindingRefs.includes(ref) ||
				f.bindingRefs.includes(c.selector) ||
				(uniqueProps.has(c.prop) && f.bindingRefs.includes(c.prop))
		);
		return fac ? statusFromFactory(fac, c.missing) : null;
	}
	return c.missing
		? { factoryName: c.factory, status: 'New', isNew: true }
		: { factoryName: c.factory, status: 'Only here', isNew: false };
}

function buildViewMarkers(view: AnnotatedView, resp?: Responsibilities) {
	const propCounts = new Map<string, number>();
	for (const c of view.callouts) propCounts.set(c.prop, (propCounts.get(c.prop) ?? 0) + 1);
	const uniqueProps = new Set([...propCounts.entries()].filter(([, n]) => n === 1).map(([p]) => p));
	const numByFactory = new Map<string, { num: number; status: FactoryStatusLabel; isNew: boolean }>();
	const markers: FactoryMarker[] = [];
	for (const c of view.callouts) {
		const resolved = resolveFactoryMarker(c, resp, uniqueProps);
		if (!resolved) continue;
		let entry = numByFactory.get(resolved.factoryName);
		if (!entry) {
			entry = { num: numByFactory.size + 1, status: resolved.status, isNew: resolved.isNew };
			numByFactory.set(resolved.factoryName, entry);
		}
		markers.push({ callout: c, num: entry.num, factoryName: resolved.factoryName, status: entry.status, isNew: entry.isNew });
	}
	return { markers, factories: [...numByFactory.entries()].map(([name, info]) => ({ name, ...info })) };
}

function svgCallout(m: FactoryMarker, badge: { cx: number; cy: number; r: number }): string {
	const c = m.callout;
	const stroke = m.isNew ? '#d97706' : '#00746f';
	const fill = m.isNew ? 'rgba(245,158,11,0.14)' : 'rgba(0,116,111,0.08)';
	const dash = m.isNew ? ' stroke-dasharray="6 3"' : '';
	const ax = Math.round(clamp(badge.cx, c.box.x, c.box.x + c.box.width));
	const ay = Math.round(clamp(badge.cy, c.box.y, c.box.y + c.box.height));
	const fontSize = Math.max(10, Math.round(badge.r * 0.92));
	return [
		`<g data-callout-index="${m.num}" data-callout-selector="${esc(c.selector)}" data-callout-factory="${esc(m.factoryName)}" data-callout-missing="${m.isNew}" data-box-x="${c.box.x}" data-box-y="${c.box.y}" data-box-w="${c.box.width}" data-box-h="${c.box.height}" data-badge-cx="${badge.cx}" data-badge-cy="${badge.cy}" data-badge-r="${badge.r}">`,
		`<rect x="${c.box.x}" y="${c.box.y}" width="${c.box.width}" height="${c.box.height}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="2"${dash}/>`,
		`<line x1="${badge.cx}" y1="${badge.cy}" x2="${ax}" y2="${ay}" stroke="${stroke}" stroke-width="2"/>`,
		`<circle cx="${badge.cx}" cy="${badge.cy}" r="${badge.r}" fill="${stroke}" stroke="#ffffff" stroke-width="2"/>`,
		`<text x="${badge.cx}" y="${badge.cy}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="system-ui,sans-serif" font-weight="700" font-size="${fontSize}">${m.num}</text>`,
		'</g>'
	].join('');
}

const chipClasses: Record<FactoryStatusLabel, string> = {
	New: 'status-chip new',
	Shared: 'status-chip shared',
	'Only here': 'status-chip local'
};

function factoriesUsedTable(factories: Array<{ name: string; num: number; status: FactoryStatusLabel; isNew: boolean }>): string {
	if (!factories.length) return '<div class="factories-used"><h4>Factories used</h4><p>No factories used in this view.</p></div>';
	const rows = factories
		.map((f) => {
			const pillCls = f.isNew ? 'num-pill amber' : 'num-pill';
			return `<tr data-legend-index="${f.num}"><td><span class="${pillCls}">${f.num}</span></td><td><strong>${esc(f.name)}</strong></td><td><span class="${chipClasses[f.status]}">${esc(f.status)}</span></td></tr>`;
		})
		.join('');
	return `<div class="factories-used"><h4>Factories used</h4><div class="legend-wrap"><table class="callout-legend" data-callout-legend><thead><tr><th style="width:2.4rem">#</th><th>Factory</th><th style="width:5.2rem">Status</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function renderViewCard(view: AnnotatedView, resp?: Responsibilities): string {
	const { markers, factories } = buildViewMarkers(view, resp);
	const newCount = factories.filter((f) => f.isNew).length;
	const newBadge = newCount ? `<span class="view-badge amber">${newCount} new</span>` : '';
	const allBoxes = markers.map((m) => m.callout.box);
	const placed: Array<{ cx: number; cy: number; r: number }> = [];
	const overlays = markers
		.map((m) => {
			const badge = placeBadge(m.callout.box, allBoxes, placed, { width: view.width, height: view.height });
			placed.push(badge);
			return svgCallout(m, badge);
		})
		.join('');
	return `<div class="view-card" data-annotated-view data-view-id="${esc(view.id)}" data-view-scope="${esc(view.scope)}" data-view-viewport="${esc(view.viewport)}" data-view-target="${esc(view.title)}">
<div class="view-head"><div><strong>${esc(view.viewport)}</strong> · ${view.width}×${view.height}</div><div><span class="view-badge">${factories.length} factories</span> ${newBadge}</div></div>
<div class="callout-stack">
<div class="callout-canvas is-${view.viewport}" data-callout-canvas><img src="${esc(view.imageDataUri)}" alt="${esc(view.title)} (${esc(view.viewport)})" width="${view.width}" height="${view.height}"><svg class="callout-svg" viewBox="0 0 ${view.width} ${view.height}" preserveAspectRatio="xMidYMid meet">${overlays}</svg></div>
${factoriesUsedTable(factories)}
</div></div>`;
}

export function annotatedViewsHtml(views?: AnnotatedView[], resp?: Responsibilities): string {
	if (!views?.length) return '';
	const groups = new Map<string, { label: string; items: AnnotatedView[] }>();
	for (const view of views) {
		const key = `${view.scope}:${view.component ?? view.title}`;
		const existing = groups.get(key) ?? { label: `${view.scope === 'page' ? 'Page' : 'Component'}: ${view.title}`, items: [] };
		existing.items.push(view);
		groups.set(key, existing);
	}
	const sections = [...groups.values()]
		.map((g) => `<div class="views-group"><h3>${esc(g.label)}</h3>${g.items.map((v) => renderViewCard(v, resp)).join('')}</div>`)
		.join('');
	return `<h2>Annotated screenshots · ${views.length} views</h2><div data-annotated-views>${sections}</div>`;
}

export function statesSectionHtml(states: PlanState[], thumbnails?: StateThumbnail[]): string {
	const byName = new Map((thumbnails ?? []).map((t) => [t.name.toLowerCase(), t]));
	return states
		.map((s) => {
			const thumb = byName.get(s.name.toLowerCase());
			const img = thumb ? `<img class="state-thumb" data-state-thumb="${esc(s.name)}" src="${esc(thumb.imageDataUri)}" alt="${esc(s.name)} state" width="${thumb.width}" height="${thumb.height}">` : '';
			const detail = 'when' in s ? `<h3>${esc(s.shows)}</h3><p>${esc(s.when)}</p>` : `<p>Excluded · ${esc(s.notApplicable)}</p>`;
			return `<article class="state-card" data-ui-state="${esc(s.name)}"><small>${esc(s.name)}</small>${img}${detail}</article>`;
		})
		.join('');
}
