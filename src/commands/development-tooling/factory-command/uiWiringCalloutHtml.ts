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
.callout-stack{display:flex;flex-direction:column;gap:1rem;align-items:stretch}
.callout-canvas{position:relative;width:100%;border:1px solid #cbd5e1;border-radius:.5rem;overflow:hidden;background:#f8fafc;line-height:0}
.callout-canvas.is-phone{max-width:440px}
.callout-canvas.is-tablet{max-width:860px}
.callout-canvas img{display:block;width:100%;height:auto}
.callout-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.callout-legend{width:100%;border-collapse:collapse;font-size:.85rem;table-layout:fixed}
.callout-legend th{text-align:left;font-size:.74rem;text-transform:uppercase;letter-spacing:.05em;color:#526675;border-bottom:1px solid #d4dfe6;padding:.45rem .45rem;overflow-wrap:anywhere}
.callout-legend td{padding:.5rem .45rem;border-bottom:1px solid #eef2f6;vertical-align:top;overflow-wrap:anywhere;word-break:break-word}
.legend-wrap{overflow-x:auto;max-width:100%}
.callout-legend tr.is-missing{background:#fffbeb}
.num-pill{display:inline-flex;align-items:center;justify-content:center;min-width:1.5rem;height:1.5rem;padding:0 .35rem;border-radius:999px;background:#00746f;color:#fff;font-weight:700;font-size:.76rem}
.num-pill.amber{background:#d97706;color:#fff}
.num-pill.muted{background:#94a3b8;color:#fff}
.step-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.8rem;color:#0f4c5c}
.step-code.amber{color:#92400e;font-weight:700}
.amber-tag{display:inline-block;margin-left:.4rem;background:#fef3c7;color:#92400e;border:1px solid #f59e0b;border-radius:.3rem;padding:.05rem .35rem;font-size:.72rem;font-weight:700}
.state-card{background:#fff;border:1px solid #d4dfe6;border-radius:.75em;padding:1em;display:flex;flex-direction:column;gap:.45rem}
.state-thumb{width:100%;height:auto;border-radius:.45rem;border:1px solid #d4dfe6;display:block}
`;

function clamp(val: number, min: number, max: number): number {
	return Math.min(Math.max(val, min), max);
}

function hitsBox(cx: number, cy: number, r: number, b: CalloutBox): boolean {
	const nx = clamp(cx, b.x, b.x + b.width);
	const ny = clamp(cy, b.y, b.y + b.height);
	const dx = cx - nx;
	const dy = cy - ny;
	return dx * dx + dy * dy < (r + 1) * (r + 1);
}

function candidatePositions(b: CalloutBox, r: number): Array<[number, number]> {
	const d1 = r + 7;
	const d2 = r * 2.8 + 10;
	const midX = b.x + b.width / 2;
	const midY = b.y + b.height / 2;
	return [
		[b.x + r, b.y - d1],
		[b.x + b.width - r, b.y - d1],
		[b.x - d1, midY],
		[b.x + b.width + d1, midY],
		[b.x + r, b.y + b.height + d1],
		[b.x + b.width - r, b.y + b.height + d1],
		[midX, b.y - d1],
		[midX, b.y + b.height + d1],
		[b.x + r, b.y - d2],
		[b.x + b.width + d2, midY],
		[b.x - d2, midY],
		[b.x + r, b.y + b.height + d2]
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
	const clean = cands.find(
		([cx, cy]) => !hitsPlaced(cx, cy) && !allBoxes.some((b) => hitsBox(cx, cy, r, b))
	);
	if (clean) return { cx: Math.round(clean[0]), cy: Math.round(clean[1]), r };
	const noOwn = cands.find(([cx, cy]) => !hitsPlaced(cx, cy) && !hitsBox(cx, cy, r, box));
	if (noOwn) return { cx: Math.round(noOwn[0]), cy: Math.round(noOwn[1]), r };
	const fallback = cands[0] ?? [
		clamp(box.x - r - 6, r + 2, Math.max(r + 2, bounds.width - r - 2)),
		clamp(box.y - r - 6, r + 2, Math.max(r + 2, bounds.height - r - 2))
	];
	return { cx: Math.round(fallback[0]), cy: Math.round(fallback[1]), r };
}

function svgCallout(c: AnnotatedCallout, badge: { cx: number; cy: number; r: number }): string {
	const stroke = c.missing ? '#d97706' : '#00746f';
	const fill = c.missing ? 'rgba(245,158,11,0.14)' : 'rgba(0,116,111,0.08)';
	const dash = c.missing ? ' stroke-dasharray="6 3"' : '';
	const ax = Math.round(clamp(badge.cx, c.box.x, c.box.x + c.box.width));
	const ay = Math.round(clamp(badge.cy, c.box.y, c.box.y + c.box.height));
	const fontSize = Math.max(10, Math.round(badge.r * 0.92));
	return [
		`<g data-callout-index="${c.index}" data-callout-selector="${esc(c.selector)}" data-callout-factory="${esc(c.factory)}.${esc(c.step)}" data-callout-missing="${c.missing}" data-box-x="${c.box.x}" data-box-y="${c.box.y}" data-box-w="${c.box.width}" data-box-h="${c.box.height}" data-badge-cx="${badge.cx}" data-badge-cy="${badge.cy}" data-badge-r="${badge.r}">`,
		`<rect x="${c.box.x}" y="${c.box.y}" width="${c.box.width}" height="${c.box.height}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="2"${dash}/>`,
		`<line x1="${badge.cx}" y1="${badge.cy}" x2="${ax}" y2="${ay}" stroke="${stroke}" stroke-width="2"/>`,
		`<circle cx="${badge.cx}" cy="${badge.cy}" r="${badge.r}" fill="${stroke}" stroke="#ffffff" stroke-width="2"/>`,
		`<text x="${badge.cx}" y="${badge.cy}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="system-ui,sans-serif" font-weight="700" font-size="${fontSize}">${c.index}</text>`,
		'</g>'
	].join('');
}

function uiOnlyOwner(own?: Responsibilities['ownership'][number]): string | undefined {
	if (!own) return undefined;
	if (own.category === 'ui-only-formatting') return `UI-only formatting (${own.formattingHelper ?? 'shared'})`;
	if (own.category === 'ui-only-local-control') return `UI-only control (${own.reason ?? 'local'})`;
	return undefined;
}

function proposedOwnerFor(
	item: { selector: string; component: string; prop: string },
	resp?: Responsibilities
): string {
	if (!resp) return '—';
	const own = resp.ownership.find((o) => o.selector === item.selector);
	const uiOnly = uiOnlyOwner(own);
	if (uiOnly) return uiOnly;
	const ref = `${item.component}.${item.prop}`;
	const fac = resp.factories.find((f) => f.bindingRefs.includes(ref) || f.bindingRefs.includes(item.selector));
	return fac ? `${fac.name} [${fac.status}]` : (own?.category ?? '—');
}

function legendTable(view: AnnotatedView, resp?: Responsibilities): string {
	const matchedRows = view.callouts.map((c) => {
		const pillCls = c.missing ? 'num-pill amber' : 'num-pill';
		const codeCls = c.missing ? 'step-code amber' : 'step-code';
		const badge = c.missing ? '<span class="amber-tag">Missing</span>' : '';
		const proposed = resp ? `<td>${esc(proposedOwnerFor(c, resp))}</td>` : '';
		return `<tr class="${c.missing ? 'is-missing' : ''}" data-legend-index="${c.index}"><td><span class="${pillCls}">${c.index}</span></td><td><strong>${esc(c.label)}</strong> <code>(${esc(c.prop)})</code></td>${proposed}<td><span class="${codeCls}">${esc(c.factory)}.${esc(c.step)}</span>${badge}</td><td>${esc(c.kind)}</td></tr>`;
	});
	const unmatchedRows = (view.unmatched ?? []).map((u) => {
		const codeCls = u.missing ? 'step-code amber' : 'step-code';
		const badge = u.missing ? '<span class="amber-tag">Missing</span>' : '';
		const proposed = resp ? `<td>${esc(proposedOwnerFor(u, resp))}</td>` : '';
		return `<tr class="${u.missing ? 'is-missing' : ''}" data-legend-unmatched="true"><td><span class="num-pill muted">—</span></td><td><strong>${esc(u.label)}</strong> <code>(${esc(u.prop)})</code></td>${proposed}<td><span class="${codeCls}">${esc(u.factory)}.${esc(u.step)}</span>${badge}</td><td>${esc(u.kind)}</td></tr>`;
	});
	const body = [...matchedRows, ...unmatchedRows].join('');
	if (!body) return '<p>No callouts mapped for this view.</p>';
	const propHead = resp ? '<th>Proposed owner</th>' : '';
	return `<table class="callout-legend" data-callout-legend><thead><tr><th>#</th><th>Element</th>${propHead}<th>Current binding (legacy)</th><th>Kind</th></tr></thead><tbody>${body}</tbody></table>`;
}

function renderViewCard(view: AnnotatedView, resp?: Responsibilities): string {
	const missingCount = view.callouts.filter((c) => c.missing).length;
	const missingBadge = missingCount
		? `<span class="view-badge amber">${missingCount} missing</span>`
		: '';
	const allBoxes = view.callouts.map((c) => c.box);
	const placed: Array<{ cx: number; cy: number; r: number }> = [];
	const overlays = view.callouts
		.map((c) => {
			const badge = placeBadge(c.box, allBoxes, placed, { width: view.width, height: view.height });
			placed.push(badge);
			return svgCallout(c, badge);
		})
		.join('');
	const sub = view.component ? ` · <code>${esc(view.component)}</code>` : '';
	const canvasCls = `callout-canvas is-${view.viewport}`;
	return `<div class="view-card" data-annotated-view data-view-id="${esc(view.id)}" data-view-scope="${esc(view.scope)}" data-view-viewport="${esc(view.viewport)}" data-view-target="${esc(view.title)}">
<div class="view-head"><div><strong>${esc(view.viewport)}</strong> · ${view.width}×${view.height}${sub}</div><div><span class="view-badge">${view.callouts.length} callouts</span> ${missingBadge}</div></div>
<div class="callout-stack">
<div class="${canvasCls}" data-callout-canvas><img src="${esc(view.imageDataUri)}" alt="${esc(view.title)} (${esc(view.viewport)})" width="${view.width}" height="${view.height}"><svg class="callout-svg" viewBox="0 0 ${view.width} ${view.height}" preserveAspectRatio="xMidYMid meet">${overlays}</svg></div>
<div class="legend-wrap">${legendTable(view, resp)}</div>
</div></div>`;
}

export function annotatedViewsHtml(views?: AnnotatedView[], resp?: Responsibilities): string {
	if (!views?.length) return '';
	const groups = new Map<string, { label: string; items: AnnotatedView[] }>();
	for (const view of views) {
		const key = `${view.scope}:${view.component ?? view.title}`;
		const existing = groups.get(key) ?? {
			label: `${view.scope === 'page' ? 'Page' : 'Component'}: ${view.title}`,
			items: []
		};
		existing.items.push(view);
		groups.set(key, existing);
	}
	const sections = [...groups.values()]
		.map(
			(g) =>
				`<div class="views-group"><h3>${esc(g.label)}</h3>${g.items.map((v) => renderViewCard(v, resp)).join('')}</div>`
		)
		.join('');
	return `<h2>Annotated screenshots · ${views.length} views</h2><div data-annotated-views>${sections}</div>`;
}

export function statesSectionHtml(states: PlanState[], thumbnails?: StateThumbnail[]): string {
	const byName = new Map((thumbnails ?? []).map((t) => [t.name.toLowerCase(), t]));
	return states
		.map((s) => {
			const thumb = byName.get(s.name.toLowerCase());
			const img = thumb
				? `<img class="state-thumb" data-state-thumb="${esc(s.name)}" src="${esc(thumb.imageDataUri)}" alt="${esc(s.name)} state" width="${thumb.width}" height="${thumb.height}">`
				: '';
			const detail =
				'when' in s
					? `<h3>${esc(s.shows)}</h3><p>${esc(s.when)}</p>`
					: `<p>Excluded · ${esc(s.notApplicable)}</p>`;
			return `<article class="state-card" data-ui-state="${esc(s.name)}"><small>${esc(s.name)}</small>${img}${detail}</article>`;
		})
		.join('');
}
