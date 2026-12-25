// A planner accounts for every input, guard and repeat key in every resolved view.
import type { View, FieldInfo, DataPage } from './contracts';

export function pageData(
	operation: string,
	factory: string | null,
	schema: FieldInfo[],
	pages: DataPage[]
) {
	if (schema.some((f) => !f.grant || f.write !== 'never'))
		throw Error('Query fields require read and write policies');
	const declared = new Map(schema.map((f) => [f.key, f]));
	if (declared.size !== schema.length) throw Error('Duplicate field');
	const views = pages.map((page) => traceView(page, declared, schema));
	const fields = schema
		.filter((f) => views.some((v) => v.select.includes(f.key)))
		.map((f) => ({
			...f,
			consumers: views.flatMap((v) =>
				v.uses.filter((u) => u.fields.includes(f.key)).map((u) => v.name + ' / ' + u.consumer)
			)
		}));
	return { factory, views, fields, query: { operation, select: fields.map((f) => f.key) } };
}

function traceView(
	{ name, view, bindings }: DataPage,
	declared: ReadonlyMap<string, FieldInfo>,
	schema: FieldInfo[]
) {
	const uses: { value: string; consumer: string; fields: string[]; local?: string }[] = [];
	function trace(value: string, consumer: string) {
		const source = Object.hasOwn(bindings, value) ? bindings[value] : null;
		if (!source || (!source.local && !source.fields?.length))
			throw Error('Unmapped value ' + name + '.' + value);
		for (const field of source.fields ?? [])
			if (!declared.has(field)) throw Error('Unknown query field ' + field);
		uses.push({ value, consumer, fields: source.fields ?? [], local: source.local });
	}
	for (const node of view) visit(node, trace);
	const selected = schema.filter((f) => uses.some((u) => u.fields.includes(f.key)));
	return { name, uses, select: selected.map((f) => f.key) };
}
function visit(node: View, trace: (value: string, consumer: string) => void, scope = '') {
	if (node.each) {
		trace(scope + node.each.from, node.component + ' collection');
		scope += node.each.from + '[].';
		trace(scope + node.each.key, node.component + ' key');
	}
	if (node.when) trace(scope + node.when, node.component + ' visibility');
	for (const [prop, path] of Object.entries(node.props ?? {}))
		trace(scope + path, node.component + '.' + prop);
	for (const children of Object.values(node.slots ?? {}))
		for (const child of children) visit(child, trace, scope);
}
