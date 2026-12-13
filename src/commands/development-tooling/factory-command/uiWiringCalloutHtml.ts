// @harness-uid u_kw7hf3onif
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
.views-group{margin:1.25rem 0 2rem}
.views-group h3{font-size:1.1rem;margin:0 0 .75rem;color:#182c3a}
.view-card{background:#fff;border:1px solid #d4dfe6;border-radius:.75rem;padding:1rem;margin-bottom:1.1rem}
.view-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem;margin-bottom:.75rem;font-size:.85rem;color:#425763}
.view-head strong{color:#182c3a;text-transform:capitalize}
.view-badge{background:#e4eef4;color:#182c3a;padding:.15rem .5rem;border-radius:999px;font-weight:600;font-size:.75rem}
.view-badge.amber{background:#fef3c7;color:#92400e;border:1px solid #f59e0b}
.callout-grid{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(260px,1fr);gap:1rem;align-items:start}
.callout-canvas{position:relative;border:1px solid #cbd5e1;border-radius:.5rem;overflow:hidden;background:#f8fafc;line-height:0}
.callout-canvas img{display:block;width:100%;height:auto}
.callout-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.callout-legend{width:100%;border-collapse:collapse;font-size:.82rem}
.callout-legend th{text-align:left;font-size:.72rem;text-transform:uppercase;letter-spacing:.05em;color:#526675;border-bottom:1px solid #d4dfe6;padding:.4rem .45rem}
.callout-legend td{padding:.45rem;border-bottom:1px solid #eef2f6;vertical-align:top;overflow-wrap:anywhere}
.callout-legend tr.is-missing{background:#fffbeb}
.num-pill{display:inline-flex;align-items:center;justify-content:center;min-width:1.45rem;height:1.45rem;padding:0 .3rem;border-radius:999px;background:#00746f;color:#fff;font-weight:700;font-size:.74rem}
.num-pill.amber{background:#d97706;color:#fff}
.num-pill.muted{background:#94a3b8;color:#fff}
.step-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.76rem;color:#0f4c5c}
.step-code.amber{color:#92400e;font-weight:700}
.amber-tag{display:inline-block;margin-left:.35rem;background:#fef3c7;color:#92400e;border:1px solid #f59e0b;border-radius:.3rem;padding:.05rem .35rem;font-size:.7rem;font-weight:700}
.state-card{background:#fff;border:1px solid #d4dfe6;border-radius:.75em;padding:1em;display:flex;flex-direction:column;gap:.45rem}
.state-thumb{width:100%;height:auto;border-radius:.45rem;border:1px solid #d4dfe6;display:block}
@media (max-width:860px){.callout-grid{grid-template-columns:1fr}}
`;

function svgCallout(c: AnnotatedCallout, viewWidth: number, viewHeight: number): string {
	const stroke = c.missing ? '#d97706' : '#00746f';
	const fill = c.missing ? 'rgba(245,158,11,0.22)' : 'rgba(0,116,111,0.14)';
	const dash = c.missing ? ' stroke-dasharray="6 3"' : '';
	const radius = Math.max(11, Math.min(16, Math.round(viewWidth / 85)));
	const cx = Math.min(Math.max(c.box.x, radius + 2), Math.max(radius + 2, viewWidth - radius - 2));
	const cy = Math.min(Math.max(c.box.y, radius + 2), Math.max(radius + 2, viewHeight - radius - 2));
	const fontSize = Math.max(10, Math.round(radius * 0.95));
	return [
		`<g data-callout-index="${c.index}" data-callout-selector="${esc(c.selector)}" data-callout-factory="${esc(c.factory)}.${esc(c.step)}" data-callout-missing="${c.missing}" data-box-x="${c.box.x}" data-box-y="${c.box.y}" data-box-w="${c.box.width}" data-box-h="${c.box.height}">`,
		`<rect x="${c.box.x}" y="${c.box.y}" width="${c.box.width}" height="${c.box.height}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="2.5"${dash}/>`,
		`<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${stroke}" stroke="#ffffff" stroke-width="2"/>`,
		`<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="system-ui,sans-serif" font-weight="700" font-size="${fontSize}">${c.index}</text>`,
		'</g>'
	].join('');
}

function legendTable(view: AnnotatedView): string {
	const matchedRows = view.callouts.map((c) => {
		const pillCls = c.missing ? 'num-pill amber' : 'num-pill';
		const codeCls = c.missing ? 'step-code amber' : 'step-code';
		const badge = c.missing ? '<span class="amber-tag">Missing</span>' : '';
		return `<tr class="${c.missing ? 'is-missing' : ''}" data-legend-index="${c.index}"><td><span class="${pillCls}">${c.index}</span></td><td><strong>${esc(c.label)}</strong><br><code>${esc(c.prop)}</code></td><td><span class="${codeCls}">${esc(c.factory)}.${esc(c.step)}</span>${badge}</td><td>${esc(c.kind)}</td></tr>`;
	});
	const unmatchedRows = (view.unmatched ?? []).map((u) => {
		const codeCls = u.missing ? 'step-code amber' : 'step-code';
		const badge = u.missing ? '<span class="amber-tag">Missing</span>' : '';
		return `<tr class="${u.missing ? 'is-missing' : ''}" data-legend-unmatched="true"><td><span class="num-pill muted">—</span></td><td><strong>${esc(u.label)}</strong><br><code>${esc(u.prop)}</code></td><td><span class="${codeCls}">${esc(u.factory)}.${esc(u.step)}</span>${badge}</td><td>${esc(u.kind)}</td></tr>`;
	});
	const body = [...matchedRows, ...unmatchedRows].join('');
	if (!body) return '<p>No callouts mapped for this view.</p>';
	return `<table class="callout-legend" data-callout-legend><thead><tr><th>#</th><th>Element</th><th>Factory step</th><th>Kind</th></tr></thead><tbody>${body}</tbody></table>`;
}

function renderViewCard(view: AnnotatedView): string {
	const missingCount = view.callouts.filter((c) => c.missing).length;
	const missingBadge = missingCount
		? `<span class="view-badge amber">${missingCount} missing</span>`
		: '';
	const overlays = view.callouts.map((c) => svgCallout(c, view.width, view.height)).join('');
	const sub = view.component ? ` · <code>${esc(view.component)}</code>` : '';
	return `<div class="view-card" data-annotated-view data-view-id="${esc(view.id)}" data-view-scope="${esc(view.scope)}" data-view-viewport="${esc(view.viewport)}" data-view-target="${esc(view.title)}">
<div class="view-head"><div><strong>${esc(view.viewport)}</strong> · ${view.width}×${view.height}${sub}</div><div><span class="view-badge">${view.callouts.length} callouts</span> ${missingBadge}</div></div>
<div class="callout-grid">
<div class="callout-canvas" data-callout-canvas><img src="${esc(view.imageDataUri)}" alt="${esc(view.title)} (${esc(view.viewport)})" width="${view.width}" height="${view.height}"><svg class="callout-svg" viewBox="0 0 ${view.width} ${view.height}" preserveAspectRatio="xMidYMid meet">${overlays}</svg></div>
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
