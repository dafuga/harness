// @harness-uid u_kw7hf3onif
import { parse, type AST } from 'svelte/compiler';
import { walk } from './uiWiringSource';

// Emit the approved Projects mark at build time. Detail files cannot load runtime imports.
function projectIcon(label: string) {
	return `
      {#if mark === 'checkerboard'}
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h6v6H3zM15 3h6v6h-6zM9 9h6v6H9zM3 15h6v6H3zM15 15h6v6h-6z"/></svg>
      {:else if mark === 'calendar'}
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="6" width="14" height="14" rx="2"/><path d="M8 3v6M16 3v6M5 10h14M9 14h6M9 17h4"/></svg>
      {:else if mark === 'house'}
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-6 9 6M5 10h14M6 10v9M18 10v9M4 20h16M10 19v-6h4v6"/></svg>
      {:else}
        {${label}.slice(0, 1).toUpperCase()}
      {/if}
`.trim();
}
const pages = new Map([
	['packages/hub/src/built/pages/HubProjectDetailPage.svelte', 'name'],
	['packages/hub/src/built/pages/HubTaskDetailPage.svelte', 'project']
]);
function markSlot(el: AST.RegularElement, source: string) {
	if (!['div', 'span', 'i'].includes(el.name)) return undefined;
	const children = el.fragment.nodes.filter((n) => n.type !== 'Text' || n.data.trim());
	const node = children[0];
	if (children.length !== 1 || node.type !== 'ExpressionTag') return undefined;
	const expression = source.slice(node.start, node.end).slice(1, -1).trim();
	const marked = el.attributes.some(
		(a) => a.type === 'Attribute' && a.name === 'data-project-mark'
	);
	if (
		expression === 'mark' ||
		(expression === 'displayInitial' && /project-mark/.test(source.slice(el.start, node.start))) ||
		(marked && /^[a-zA-Z_$][\w$]*$/.test(expression))
	)
		return node;
	return undefined;
}
function expand(content: string, label: string) {
	const slots: AST.ExpressionTag[] = [];
	walk(parse(content, { modern: true }).fragment, (n) => {
		if (n.type !== 'RegularElement') return;
		const slot = markSlot(n as unknown as AST.RegularElement, content);
		if (slot) slots.push(slot);
	});
	for (const { start, end } of slots.reverse())
		content = content.slice(0, start) + projectIcon(label) + content.slice(end);
	return content;
}
export function resolveProjectMarks(code: unknown) {
	if (typeof code !== 'string') return code;
	try {
		const bundle = JSON.parse(code);
		for (const file of bundle.files) {
			const label = pages.get(file.path);
			if (label) file.content = expand(file.content, label);
		}
		return JSON.stringify(bundle);
	} catch {
		return code;
	}
}
