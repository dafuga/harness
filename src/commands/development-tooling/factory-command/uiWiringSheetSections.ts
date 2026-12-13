// @harness-uid u_kw7hf3onif
import type { Responsibilities } from './uiWiringViews.types';

function esc(text: string): string {
	return text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

export const RESPONSIBILITIES_CSS = `
.resp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:1rem;margin:.75rem 0 1.5rem}
.resp-card{background:#fff;border:1px solid #d4dfe6;border-radius:.75em;padding:1rem;overflow-wrap:anywhere}
.resp-card h3{margin:.2rem 0 .45rem;font-size:1.05rem}
.resp-meta{font-size:.82rem;color:#425763;margin:.25rem 0}
.resp-list{margin:.4rem 0 0;padding-left:1.15rem;font-size:.86rem}
.resp-list li{margin:.25rem 0}
.resp-tag{display:inline-block;padding:.1rem .45rem;border-radius:999px;font-size:.73rem;font-weight:700;background:#e4eef4;color:#182c3a;margin-right:.35rem}
.resp-tag.warn{background:#fef3c7;color:#92400e;border:1px solid #f59e0b}
.resp-tag.ok{background:#d1fae5;color:#065f46}
.resp-tag.ui{background:#e0e7ff;color:#3730a3}
`;

function ownerText(o: Responsibilities['ownership'][number], fallback: string): string {
	if (o.category === 'ui-only-formatting') {
		const inputs = (o.rawInputs ?? []).join(', ') || 'none';
		return `${o.formattingHelper ?? 'shared formatter'} (inputs: ${inputs})`;
	}
	if (o.factory) return `${o.factory}.${o.step} (${o.port})`;
	return o.reason ?? fallback;
}

function categoryClass(category: Responsibilities['ownership'][number]['category']): string {
	if (category === 'verified-business') return 'resp-tag ok';
	if (category.startsWith('ui-only')) return 'resp-tag ui';
	return 'resp-tag warn';
}
export function responsibilitiesText(resp?: Responsibilities, kind: 'page' | 'component' = 'page'): string[] {
	if (!resp) return [];
	const topHeading = kind === 'component' ? '## Component scope' : '## Page composition and navigation';
	const lines: string[] = [
		'',
		topHeading,
		`- Page • ${resp.page.component} • owns: ${resp.page.owns.join('; ')} • children: ${resp.page.childComponents.join(', ') || 'none'}`,
		...resp.page.navigation.map(
			(n) => `- Nav • ${n.label} (${n.selector}) • kind: ${n.kind}${n.target ? ` → ${n.target}` : ''}`
		),
		'',
		'## Component breakdown',
		...resp.components.map(
			(c) =>
				`- ${c.name} (${c.component}) • decision: ${c.decision}${c.reusedFrom ? ` from ${c.reusedFrom}` : ''} • inputs: ${c.inputs.join(', ') || 'none'} • outputs: ${c.outputs.join(', ') || 'none'} • ui-only: ${c.uiOnlyControls.map((u) => `${u.label}[${u.kind}]`).join(', ') || 'none'} • states: ${c.states.join(', ') || 'none'}`
		),
		'',
		'## Factory boundaries',
		...resp.factories.flatMap((f) => [
			`- ${f.name}${f.purpose ? ` (${f.purpose})` : ''} • status: ${f.status} • multiple uses: ${f.multipleUses ? 'yes' : 'no'} (${f.uses.join(', ')}) • refs: ${f.bindingRefs.join(', ') || 'none'}`,
			...f.steps.map(
				(s) =>
					`  • step ${s.id} (${s.role}) • in: ${s.inputs.join(', ') || 'none'} • out: ${s.outputs.join(', ') || 'none'}`
			)
		]),
		'',
		'## Ownership classification',
		...resp.ownership.map(
			(o) => `- [${o.category}] ${o.label} (${o.selector}) • ${o.component} → ${ownerText(o, 'no factory')}`
		),
		'',
		'## Separate approval requirements',
		...resp.approvals.map((a) => `- [${a.status}] ${a.kind}: ${a.target} — ${a.reason}`)
	];
	return lines;
}

function pageCompositionHtml(page: Responsibilities['page']): string {
	const nav = page.navigation.length
		? page.navigation
				.map(
					(n) =>
						`<li><strong>${esc(n.label)}</strong> <code>${esc(n.selector)}</code> (${esc(n.kind)}${n.target ? ` → ${esc(n.target)}` : ''})</li>`
				)
				.join('')
		: '<li>No separate navigation controls</li>';
	const children = page.childComponents.length
		? page.childComponents.map((c) => `<code>${esc(c)}</code>`).join(', ')
		: 'None (standalone)';
	return `<div class="resp-card" data-page-composition>
<h3>${esc(page.component)}</h3>
<p class="resp-meta"><strong>Owns:</strong> ${esc(page.owns.join(' · '))}</p>
<p class="resp-meta"><strong>Assembles:</strong> ${children}</p>
<ul class="resp-list">${nav}</ul></div>`;
}

function componentsHtml(components: Responsibilities['components']): string {
	return components
		.map((c) => {
			const tagCls = c.decision === 'reuse' ? 'resp-tag ok' : 'resp-tag';
			const uiOnly = c.uiOnlyControls.length
				? c.uiOnlyControls
						.map(
							(u) =>
								`${esc(u.label)} (${esc(u.kind)}${u.helperOrOwner ? `: ${esc(u.helperOrOwner)}` : ''}${u.rawInputs?.length ? ` from ${esc(u.rawInputs.join(', '))}` : ''})`
						)
						.join('; ')
				: 'none';
			return `<div class="resp-card" data-component-card="${esc(c.name)}">
<div><span class="${tagCls}">${esc(c.decision)}</span><small>${esc(c.component)}</small></div>
<h3>${esc(c.name)}</h3>
<p class="resp-meta"><strong>Inputs:</strong> ${esc(c.inputs.join(', ') || 'none')}</p>
<p class="resp-meta"><strong>Outputs:</strong> ${esc(c.outputs.join(', ') || 'none')}</p>
<p class="resp-meta"><strong>UI-only:</strong> ${uiOnly}</p>
<p class="resp-meta"><strong>States:</strong> ${esc(c.states.join(', ') || 'none')}</p>
</div>`;
		})
		.join('');
}

function factoriesHtml(factories: Responsibilities['factories']): string {
	return factories
		.map((f) => {
			const cls = f.status === 'verified' ? 'resp-tag ok' : 'resp-tag warn';
			const multi = f.multipleUses ? '<span class="resp-tag">multiple uses</span>' : '';
			const steps = f.steps
				.map(
					(s) =>
						`<li><code>${esc(s.id)}</code> — ${esc(s.role)} (in: ${esc(s.inputs.join(', ') || 'none')} · out: ${esc(s.outputs.join(', ') || 'none')})</li>`
				)
				.join('');
			return `<div class="resp-card" data-factory-card="${esc(f.name)}">
<div><span class="${cls}">${esc(f.status)}</span>${multi}</div>
<h3>${esc(f.name)}</h3>
${f.purpose ? `<p class="resp-meta">${esc(f.purpose)}</p>` : ''}
<p class="resp-meta"><strong>Uses:</strong> ${esc(f.uses.join(', ') || 'none')}</p>
<ul class="resp-list">${steps}</ul>
</div>`;
		})
		.join('');
}

function ownershipAndApprovalsHtml(resp: Responsibilities): string {
	const rows = resp.ownership
		.map(
			(o) =>
				`<tr><td><span class="${categoryClass(o.category)}">${esc(o.category)}</span></td><td><strong>${esc(o.label)}</strong> <code>${esc(o.selector)}</code></td><td><code>${esc(o.component)}</code></td><td>${esc(ownerText(o, 'unresolved'))}</td></tr>`
		)
		.join('');
	const approvals = resp.approvals
		.map(
			(a) =>
				`<li data-approval-item="${esc(a.kind)}"><span class="resp-tag warn">${esc(a.status)}</span> <strong>${esc(a.kind)}</strong>: <code>${esc(a.target)}</code> — ${esc(a.reason)}</li>`
		)
		.join('');
	return `<h2>Ownership classification</h2>
<div class="wiring-panel" data-ownership-classification><table class="callout-legend"><thead><tr><th>Category</th><th>Element</th><th>Component</th><th>Owner / Helper</th></tr></thead><tbody>${rows}</tbody></table></div>
<h2>Separate approval requirements (no automatic approval)</h2>
<div class="wiring-panel" data-approval-requirements><ul class="resp-list">${approvals || '<li>No new approvals required</li>'}</ul></div>`;
}

export function responsibilitiesHtml(resp?: Responsibilities, kind: 'page' | 'component' = 'page'): string {
	if (!resp) return '';
	const topHeading = kind === 'component' ? 'Component scope' : 'Page composition &amp; navigation';
	return `<h2>${topHeading}</h2>
${pageCompositionHtml(resp.page)}
<h2>Component breakdown</h2>
<div class="resp-grid" data-component-breakdown>${componentsHtml(resp.components)}</div>
<h2>Factory boundaries</h2>
<div class="resp-grid" data-factory-boundaries>${factoriesHtml(resp.factories)}</div>
${ownershipAndApprovalsHtml(resp)}`;
}
