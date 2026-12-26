// @harness-uid u_kw7hf3onif
import { placeBadge } from './uiWiringPlacement';
import type {
	AnnotatedCallout,
	AnnotatedView,
	PlanState,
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
.callout-canvas.is-phone{max-width:390px}
.callout-canvas.is-tablet{max-width:768px}
.callout-canvas img{display:block;width:100%;height:auto}
.callout-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.callout-legend{width:100%;border-collapse:collapse;font-size:.85rem}
.callout-legend th{text-align:left;font-size:.74rem;text-transform:uppercase;letter-spacing:.05em;color:#526675;border-bottom:1px solid #d4dfe6;padding:.45rem .55rem}
.callout-legend td{padding:.5rem .55rem;border-bottom:1px solid #eef2f6;vertical-align:top;overflow-wrap:anywhere}
.callout-legend td:last-child{white-space:nowrap}
.callout-legend tr.is-missing{background:#fffbeb}
.num-pill{display:inline-flex;align-items:center;justify-content:center;min-width:1.5rem;height:1.5rem;padding:0 .35rem;border-radius:999px;background:#00746f;color:#fff;font-weight:700;font-size:.76rem}
.num-pill.data{background:#1d4ed8;color:#fff}
.num-pill.route{background:#334155;color:#fff}
.num-pill.amber{background:#d97706;color:#fff}
.num-pill.muted{background:#94a3b8;color:#fff}
.step-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.8rem;color:#0f4c5c}
.step-code.data{color:#1e40af;font-weight:600}
.step-code.route{color:#334155;font-weight:600}
.step-code.amber{color:#92400e;font-weight:700}
.amber-tag{display:inline-block;margin-left:.4rem;background:#fef3c7;color:#92400e;border:1px solid #f59e0b;border-radius:.3rem;padding:.05rem .35rem;font-size:.72rem;font-weight:700}
@media(max-width:640px){
.callout-legend,.callout-legend tbody{display:block}
.callout-legend thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.callout-legend tbody tr{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:.25rem .5rem;padding:.75rem .25rem;border-bottom:1px solid #eef2f6}
.callout-legend td{padding:0;border:0}
.callout-legend td:first-child{grid-row:1/4}
.callout-legend td:last-child{grid-area:1/3;color:#526675}
.callout-legend td:nth-child(3),.callout-legend td:nth-child(4){grid-column:2/-1}
.callout-legend td:nth-child(4)::before{content:"API request · ";color:#526675}
}
.state-card{background:#fff;border:1px solid #d4dfe6;border-radius:.75em;padding:1em;display:flex;flex-direction:column;gap:.45rem}
.state-thumb{width:100%;height:auto;border-radius:.45rem;border:1px solid #d4dfe6;display:block}
`;

function clamp(val: number, min: number, max: number): number {
	return Math.min(Math.max(val, min), max);
}

function displayKind(kind: AnnotatedCallout['kind']): string {
	return kind === 'field' ? 'data' : kind;
}

function calloutColors(c: Pick<AnnotatedCallout, 'kind' | 'missing'>) {
	if (c.missing)
		return {
			stroke: '#d97706',
			fill: 'rgba(245,158,11,0.14)',
			dash: ' stroke-dasharray="6 3"',
			pill: 'num-pill amber',
			code: 'step-code amber'
		};
	if (c.kind === 'route')
		return {
			stroke: '#334155',
			fill: 'rgba(51,65,85,0.08)',
			dash: '',
			pill: 'num-pill route',
			code: 'step-code route'
		};
	if (c.kind === 'field')
		return {
			stroke: '#1d4ed8',
			fill: 'rgba(29,78,216,0.08)',
			dash: '',
			pill: 'num-pill data',
			code: 'step-code data'
		};
	return {
		stroke: '#00746f',
		fill: 'rgba(0,116,111,0.08)',
		dash: '',
		pill: 'num-pill',
		code: 'step-code'
	};
}

function targetLabel(c: Pick<AnnotatedCallout, 'kind' | 'factory' | 'step' | 'route'>): string {
	if (c.kind === 'route') {
		const path = c.route ?? c.step;
		return c.factory !== 'route' ? `route ${path} -> ${c.factory}.${c.step}` : `route ${path}`;
	}
	return `${c.factory}.${c.step}`;
}

function svgCallout(c: AnnotatedCallout, badge: { cx: number; cy: number; r: number }): string {
	const { stroke, fill, dash } = calloutColors(c);
	const ax = Math.round(clamp(badge.cx, c.box.x, c.box.x + c.box.width));
	const ay = Math.round(clamp(badge.cy, c.box.y, c.box.y + c.box.height));
	const fontSize = Math.max(10, Math.round(badge.r * 0.92));
	const target = targetLabel(c);
	return [
		`<g data-callout-index="${c.index}" data-callout-selector="${esc(c.selector)}" data-callout-factory="${esc(target)}" data-callout-missing="${c.missing}" data-box-x="${c.box.x}" data-box-y="${c.box.y}" data-box-w="${c.box.width}" data-box-h="${c.box.height}" data-badge-cx="${badge.cx}" data-badge-cy="${badge.cy}" data-badge-r="${badge.r}">`,
		`<rect x="${c.box.x}" y="${c.box.y}" width="${c.box.width}" height="${c.box.height}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="2"${dash}/>`,
		`<line x1="${badge.cx}" y1="${badge.cy}" x2="${ax}" y2="${ay}" stroke="${stroke}" stroke-width="2"/>`,
		`<circle cx="${badge.cx}" cy="${badge.cy}" r="${badge.r}" fill="${stroke}" stroke="#ffffff" stroke-width="2"/>`,
		`<text x="${badge.cx}" y="${badge.cy}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="system-ui,sans-serif" font-weight="700" font-size="${fontSize}">${c.index}</text>`,
		'</g>'
	].join('');
}

function legendTable(view: AnnotatedView): string {
	const matchedRows = view.callouts.map((c) => {
		const { pill, code } = calloutColors(c);
		const badge = c.missing ? '<span class="amber-tag">Missing</span>' : '';
		const api = c.apiRequest ?? 'local only';
		return `<tr class="${c.missing ? 'is-missing' : ''}" data-legend-index="${c.index}"><td><span class="${pill}">${c.index}</span></td><td><strong>${esc(c.label)}</strong> <code>(${esc(c.prop)})</code></td><td><span class="${code}">${esc(targetLabel(c))}</span>${badge}</td><td><code>${esc(api)}</code></td><td>${esc(displayKind(c.kind))}</td></tr>`;
	});
	const unmatchedRows = (view.unmatched ?? []).map((u) => {
		const { code } = calloutColors(u);
		const badge = u.missing ? '<span class="amber-tag">Missing</span>' : '';
		const api = u.apiRequest ?? 'local only';
		return `<tr class="${u.missing ? 'is-missing' : ''}" data-legend-unmatched="true"><td><span class="num-pill muted">—</span></td><td><strong>${esc(u.label)}</strong> <code>(${esc(u.prop)})</code></td><td><span class="${code}">${esc(targetLabel(u))}</span>${badge}</td><td><code>${esc(api)}</code></td><td>${esc(displayKind(u.kind))}</td></tr>`;
	});
	const body = [...matchedRows, ...unmatchedRows].join('');
	if (!body) return '<p>No callouts mapped for this view.</p>';
	return `<table class="callout-legend" data-callout-legend><thead><tr><th>#</th><th>Element</th><th>Factory step / Route</th><th>API request</th><th>Kind</th></tr></thead><tbody>${body}</tbody></table>`;
}

function renderViewCard(view: AnnotatedView): string {
	const missingCount = view.callouts.filter((c) => c.missing).length;
	const missingBadge = missingCount
		? `<span class="view-badge amber">${missingCount} missing</span>`
		: '';
	const obstacles = [...view.callouts.map((c) => c.box), ...(view.obstacles ?? [])];
	const placed: Array<{ cx: number; cy: number; r: number }> = [];
	const overlays = view.callouts
		.map((c) => {
			const badge = placeBadge(c.box, obstacles, placed, {
				width: view.width,
				height: view.height
			});
			placed.push(badge);
			return svgCallout(c, badge);
		})
		.join('');
	const sub = view.component ? ` · <code>${esc(view.component)}</code>` : '';
	const canvasCls = `callout-canvas is-${view.viewport}`;
	const maxW = view.scope === 'component' ? ` style="max-width:${view.width}px"` : '';
	return `<div class="view-card" data-annotated-view data-view-id="${esc(view.id)}" data-view-scope="${esc(view.scope)}" data-view-viewport="${esc(view.viewport)}" data-view-target="${esc(view.title)}">
<div class="view-head"><div><strong>${esc(view.viewport)}</strong> · ${view.width}×${view.height}${sub}</div><div><span class="view-badge">${view.callouts.length} callouts</span> ${missingBadge}</div></div>
<div class="callout-stack">
<div class="${canvasCls}"${maxW} data-callout-canvas><img src="${esc(view.imageDataUri)}" alt="${esc(view.title)} (${esc(view.viewport)})" width="${view.width}" height="${view.height}"><svg class="callout-svg" viewBox="0 0 ${view.width} ${view.height}" preserveAspectRatio="xMidYMid meet">${overlays}</svg></div>
<div>${legendTable(view)}</div>
</div></div>`;
}

export function annotatedViewsHtml(views?: AnnotatedView[]): string {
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
				`<div class="views-group"><h3>${esc(g.label)}</h3>${g.items.map(renderViewCard).join('')}</div>`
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
