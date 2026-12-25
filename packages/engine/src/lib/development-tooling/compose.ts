// Trusted component catalog, data-only recipes. No arbitrary Svelte expressions in bindings.
import type { Part } from './contracts';
import type { Condition, PageValue } from './pageValues.types';
import type { PageNode } from './workspaceViews.types';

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
type Scope = { row: string; names: Record<string, string> };
type Binder = {
	value: (input: PageValue, scope: Scope) => string;
	when: (input: Condition, scope: Scope) => string;
	rows: (source: string, scope: Scope) => string;
};
function direct(input: unknown, scope: Scope) {
	if (typeof input !== 'string') throw Error('Expected a plain binding');
	return path(scope.row, input);
}
const plain: Binder = { value: direct, when: direct, rows: direct };
// Workspace pages hand each rule to the runner as data. The rule itself is never emitted as code.
const data = (input: unknown) => JSON.stringify(input).replaceAll('<', '\\u003c');
function through(method: string) {
	return (input: unknown, { names }: Scope) => {
		const rows = Object.entries(names).map(([name, row]) => identifier(name) + ': ' + row);
		return 'vm.' + method + '(' + [data(input), '{ ' + rows.join(', ') + ' }'].join(', ') + ')';
	};
}
const ruled: Binder = { value: through('read'), when: through('holds'), rows: through('rows') };

export function compose(
	parts: Record<string, Part>,
	views: PageNode[],
	options: { rules?: boolean; styles?: string[] } = {}
) {
	const imports = new Map<string, string>();
	const bind = options.rules ? ruled : plain;
	function emit(node: PageNode, scope: Scope, depth: number): string {
		const { name, props, slots } = resolveComponent(parts, imports, node);
		const row = node.each ? inside(scope, node.each, depth) : scope;
		const attrs = Object.entries(props).map(([k, v]) => k + '={' + bind.value(v, row) + '}');
		const snippets = Object.entries(slots).map(([k, children]) => {
			const body = sequence(emit, bind, children, row, depth + 1);
			return '{#snippet ' + k + '()}\n' + body + '\n{/snippet}';
		});
		let text = '<' + [name, ...attrs].join(' ') + '>\n' + snippets.join('\n') + '\n</' + name + '>';
		if (node.when) text = '{#if ' + bind.when(node.when, row) + '}\n' + text + '\n{/if}';
		if (node.each) text = loop(bind, node.each, scope, depth) + '\n' + text + '\n{/each}';
		return text;
	}
	const body = sequence(emit, bind, views, { row: 'vm', names: {} }, 0);
	const styles = (options.styles ?? []).map((file) => 'import ' + JSON.stringify(file) + ';');
	return [
		'<script>',
		...imports.values(),
		...styles,
		'let { vm } = $props();',
		'</script>',
		body
	].join('\n');
}
type Each = NonNullable<PageNode['each']>;
function inside(scope: Scope, each: Each, depth: number): Scope {
	const row = 'row' + depth;
	return { row, names: each.as ? { ...scope.names, [each.as]: row } : scope.names };
}
function loop(bind: Binder, each: Each, scope: Scope, depth: number) {
	const row = 'row' + depth;
	return '{#each ' + bind.rows(each.from, scope) + ' as ' + row + ' (' + path(row, each.key) + ')}';
}

// Alternative components for a repeated item share a loop so rows retain their original order.
function sequence(
	emit: (node: PageNode, scope: Scope, depth: number) => string,
	bind: Binder,
	nodes: PageNode[],
	scope: Scope,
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
		lines.push(loop(bind, spec, scope, depth));
		do {
			const member = nodes[i]!;
			if (
				member.each?.from !== spec.from ||
				member.each.key !== spec.key ||
				member.each.as !== spec.as ||
				!member.when
			)
				throw Error('Mismatched repeat group');
			lines.push(emit({ ...member, each: undefined }, inside(scope, spec, depth), depth));
		} while (nodes[i + 1]?.each?.group === spec.group && ++i);
		lines.push('{/each}');
	}
	return lines.join('\n');
}

function resolveComponent(
	parts: Record<string, Part>,
	imports: Map<string, string>,
	node: PageNode
) {
	const name = identifier(node.component);
	if (!Object.hasOwn(parts, name)) throw Error('Unknown component: ' + name);
	const part = parts[name]!;
	if (!/^[A-Z]/.test(name)) throw Error('Expected a Svelte component');
	imports.set(name, 'import ' + name + ' from ' + JSON.stringify(part.source) + ';');
	const props = node.props ?? {},
		slots = node.slots ?? {};
	checkPorts(Object.keys(props), part.props, []);
	checkPorts(
		[...Object.keys(props), ...Object.keys(slots)],
		[...part.props, ...(part.slots ?? [])],
		part.required ?? []
	);
	checkPorts(Object.keys(slots), part.slots ?? [], []);
	return { name, props, slots };
}
