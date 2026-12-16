// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { wiring } from './uiWiringPlan';

export function reminderExamples(plan: z.infer<typeof wiring>) {
	if (plan.target !== 'Reminders') return '';
	const tile = plan.bindings.filter((b) => b.component.endsWith('/ReminderAgendaTile.svelte'));
	if (
		!tile.some((b) => b.kind === 'action' && b.prop === 'onOpen') ||
		!tile.some((b) => b.kind === 'field' && b.prop === 'openLabel')
	)
		return '';
	return [
		'ReminderAgendaTile.svelte is standalone. Its only button is Open. Use exactly <button type="button" data-action="onOpen" data-field="openLabel">{openLabel}</button>. You may add styling and an arrow. Keep the literal data-action on the button itself. openLabel supplies text only. No row variable, onclick, callback prop or other button in this file.',
		'Render both work and personal groups directly in HubRemindersPage.svelte. Use {#each [work, personal] as group} and {#each group.rows as row} inside it. The shell owns the scope switch. Do not add scope tabs, selection state or a setter.',
		'HubRemindersPage.svelte repeats the row markup. Always show <button type="button" data-action="onOpen" onclick={row.onOpen} disabled={!row.onOpen}>Open</button> in each article. Keep New reminder visible with data-action="onNewReminder". Never gate these controls on optional callback presence.'
	].join('\n');
}
export function plainRouteInstruction(plan: z.infer<typeof wiring>) {
	const routes = plan.bindings.filter((b) => b.kind === 'route');
	if (!routes.length) return '';
	return (
		'Planned routes are plain anchors only, with no callbacks, no data-action and no onclick. Use exactly these hrefs and no other href; unplanned, dynamic, script (for example javascript:) and external hrefs are rejected: ' +
		routes.map((b) => `<a href="${b.route ?? b.step}">${b.label}</a>`).join(' ')
	);
}
function escapeText(value: string) {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/\{/g, '&#123;')
		.replace(/\}/g, '&#125;');
}
function escapeAttribute(value: string) {
	return escapeText(value).replace(/"/g, '&quot;');
}
function componentBase(path: string) {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/, '');
}
function isShellComponent(path: string) {
	return componentBase(path).endsWith('Shell');
}
function shellRouteAnchor(binding: z.infer<typeof wiring>['bindings'][number]) {
	const href = binding.route ?? binding.step;
	const current =
		href === '/home'
			? 'pathname === "/home" || pathname === "/" || pathname === "/needs-you"'
			: `pathname === ${JSON.stringify(href)}`;
	return `<a href="${escapeAttribute(href)}" aria-current={${current} ? 'page' : undefined}>${escapeText(binding.label)}</a>`;
}
export function sourceExample(plan: z.infer<typeof wiring>) {
	const paths = [...new Set(plan.bindings.map((b) => b.component))];
	return paths
		.map((path) => {
			const base = componentBase(path);
			const shell = isShellComponent(path);
			const rows = plan.bindings.filter((b) => b.component === path);
			const names = [...new Set(rows.filter((b) => b.kind !== 'route').map((b) => b.prop))];
			if (shell)
				for (const name of ['children', 'pathname']) if (!names.includes(name)) names.push(name);
			const elements = rows.map((b) => {
				if (b.kind === 'route')
					return shell
						? shellRouteAnchor(b)
						: `<a href="${escapeAttribute(b.route ?? b.step)}">${escapeText(b.label)}</a>`;
				if (b.kind === 'action')
					return `<button type="button" data-action="${escapeAttribute(b.prop)}" onclick={${b.prop}}>${escapeText(b.label)}</button>`;
				return `<span data-field="${escapeAttribute(b.prop)}">{${b.prop}}</span>`;
			});
			if (shell) elements.push('<main class="content">{@render children?.()}</main>');
			return [
				`Example for ${path}:`,
				`<script lang="ts">import type { ${base}Props } from './${base}.types';let {${names.join(',')}}: ${base}Props = $props();</script>`,
				...elements
			].join('\n');
		})
		.join('\n');
}
