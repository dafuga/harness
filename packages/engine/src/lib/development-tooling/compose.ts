// Trusted component catalog, data-only recipes. No arbitrary Svelte expressions in bindings.
import { boundPorts, viewPermission } from './pageViews';
import type { Part, View } from './contracts';

export function identifier(name: string) {
	if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(name) || ['constructor', 'prototype'].includes(name))
		throw Error('Invalid name: ' + name);
	return name;
}
export function checkPorts(actual: string[], allowed: string[], required: string[]) {
	for (const key of actual)
		if (!allowed.includes(identifier(key))) throw Error('Unknown input: ' + key);
	for (const key of required) if (!actual.includes(key)) throw Error('Missing input: ' + key);
}
function path(base: string, field: string) {
	return base + '.' + field.split('.').map(identifier).join('.');
}
export function compose(parts: Record<string, Part>, views: View[]) {
	const imports = new Map<string, string>();
	function emit(node: View, scope: string, depth: number): string {
		const { name, props, slots, bindings } = resolveComponent(parts, imports, node);
		const row = node.each ? 'row' + depth : scope;
		const attrs = Object.entries(props).map(([k, v]) => k + '={' + path(row, v) + '}');
		for (const { prop, event, field } of bindings) {
			attrs.push(
				prop + '={' + path('vm', field) + '}',
				event + '={vm.actions?.[' + JSON.stringify(field) + ']}'
			);
		}
		const snippets = Object.entries(slots).map(([k, children]) => {
			const body = sequence(emit, children, row, depth + 1);
			return '{#snippet ' + k + '()}\n' + body + '\n{/snippet}';
		});
		let text = '<' + [name, ...attrs].join(' ') + '>\n' + snippets.join('\n') + '\n</' + name + '>';
		if (node.when) text = '{#if ' + path(row, node.when) + '}\n' + text + '\n{/if}';
		if (node.each)
			text =
				'{#each ' +
				path(scope, node.each.from) +
				' as ' +
				row +
				' (' +
				path(row, node.each.key) +
				')}\n' +
				text +
				'\n{/each}';
		if (node.permission !== undefined) {
			const rule = JSON.stringify(viewPermission.parse(node.permission));
			text = '{#if vm.canView?.(' + rule + ')}\n' + text + '\n{/if}';
		}
		return text;
	}
	const body = sequence(emit, views, 'vm', 0);
	return ['<script>', ...imports.values(), 'let { vm } = $props();', '</script>', body].join('\n');
}

// Alternative components for a repeated item share a loop so rows retain their original order.
function sequence(
	emit: (node: View, scope: string, depth: number) => string,
	nodes: View[],
	scope: string,
	depth: number
): string {
	const lines: string[] = [];
	for (let i = 0; i < nodes.length; i++) {
		const node = nodes[i]!;
		const spec = node.each;
		if (!spec?.group) {
			lines.push(emit(node, scope, depth));
			continue;
		}
		const row = 'row' + depth;
		lines.push(
			'{#each ' + path(scope, spec.from) + ' as ' + row + ' (' + path(row, spec.key) + ')}'
		);
		do {
			const member = nodes[i]!;
			if (member.each?.from !== spec.from || member.each.key !== spec.key || !member.when)
				throw Error('Mismatched repeat group');
			lines.push(emit({ ...member, each: undefined }, row, depth));
		} while (nodes[i + 1]?.each?.group === spec.group && ++i);
		lines.push('{/each}');
	}
	return lines.join('\n');
}

function resolveComponent(parts: Record<string, Part>, imports: Map<string, string>, node: View) {
	const name = identifier(node.component);
	if (!Object.hasOwn(parts, name)) throw Error('Unknown component: ' + name);
	const part = parts[name]!;
	if (!/^[A-Z]/.test(name)) throw Error('Expected a Svelte component');
	imports.set(name, 'import ' + name + ' from ' + JSON.stringify(part.source) + ';');
	const props = node.props ?? {},
		slots = node.slots ?? {};
	const bindings = boundPorts(node);
	const inputs = [...Object.keys(props), ...bindings.flatMap((b) => [b.prop, b.event])];
	checkPorts(inputs, part.props, []);
	checkPorts(
		[...inputs, ...Object.keys(slots)],
		[...part.props, ...(part.slots ?? [])],
		part.required ?? []
	);
	checkPorts(Object.keys(slots), part.slots ?? [], []);
	return { name, props, slots, bindings };
}
