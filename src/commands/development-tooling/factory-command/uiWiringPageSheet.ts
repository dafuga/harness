// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { wiring } from './uiWiringPlan';

export type PageSummary = NonNullable<z.infer<typeof wiring>['pages']>[number];

export function escapeHtml(text: string) {
	return text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

export function pageTextRows(pages: PageSummary[]): string[] {
	if (!pages.length) return [];
	return [
		'',
		'## Page factory mapping',
		...pages.flatMap((p) => [
			`- Page · ${p.page} · components: ${p.components.length} · factories: ${p.factories.join(', ') || 'none'} · missing factories: ${p.missingFactories.join(', ') || 'none'}`,
			...p.components.map((c) => `- page component · ${p.page} · ${c}`),
			...p.actions.map((a) => `- page action · ${p.page} · ${a}`),
			...p.fields.map((f) => `- page field · ${p.page} · ${f}`),
			...p.routes.map((r) => `- page route · ${p.page} · ${r}`),
			...p.missingFactories.map((f) => `- page missing factory · ${p.page} · ${f}`)
		]),
		''
	];
}

export function pageMappingHtml(pages: PageSummary[]): string {
	const e = escapeHtml;
	const groups = pages
		.map((p) => {
			const list = (label: string, rows: string[]) =>
				rows.length
					? `<li>${label}<ul>${rows.map((r) => `<li><code>${e(r)}</code></li>`).join('')}</ul></li>`
					: '';
			const missing = p.missingFactories.length
				? ` <mark>Missing factories: ${p.missingFactories.map(e).join(', ')}</mark>`
				: '';
			return `<div class="wiring-group"><h3>${e(p.page)}</h3><p>factories: ${p.factories.map((f) => `<code>${e(f)}</code>`).join(', ') || 'none'}${missing}</p><ul>${list('Components', p.components)}${list('Actions', p.actions)}${list('Fields', p.fields)}${list('Routes', p.routes)}</ul></div>`;
		})
		.join('');
	return `<h2>Page factory mapping</h2><div class="wiring-panel" data-page-mapping>${groups}</div>`;
}
