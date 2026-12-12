// @harness-uid u_kw7hf3onif
import { z } from 'zod';
const record = z.record(z.string(), z.unknown());
const controls = new Set(['button', 'input', 'select', 'textarea', 'a', 'form', 'summary']);
const roles = new Set([
	'button',
	'link',
	'tab',
	'checkbox',
	'switch',
	'menuitem',
	'radio',
	'option',
	'slider'
]);
function text(value: unknown) {
	return typeof value === 'string' ? value.trim() : '';
}
function first(...values: unknown[]) {
	return values.map(text).find(Boolean) ?? '';
}
function identify(row: z.infer<typeof record>, i: number) {
	const attrs = record.safeParse(row.attributes).data ?? {};
	const tag = first(row.tag, row.tagName).toLowerCase();
	const role = first(row.role, attrs.role);
	const selector = first(row.selector, row.id, row.name, tag + '-' + (i + 1));
	const action = [
		controls.has(tag),
		roles.has(role),
		row.action,
		row.interactive,
		attrs.onclick,
		attrs['data-action']
	].some(Boolean);
	const field = first(row.field, row.dataField, attrs['data-field'], row.binding);
	const component = first(row.component, attrs['data-component']);
	const base = component ? { component } : {};
	const items: Array<{
		kind: 'action' | 'field';
		selector: string;
		label: string;
		component?: string;
	}> = [];
	if (action)
		items.push({
			...base,
			kind: 'action',
			selector,
			label: first(row.label, row.text, row.action, selector)
		});
	if (field || ['input', 'select', 'textarea', 'output'].includes(tag))
		items.push({ ...base, kind: 'field', selector, label: first(field, row.name, selector) });
	return items;
}
function rows(value: unknown): unknown[] {
	if (Array.isArray(value)) return value;
	const result = record.safeParse(value);
	if (!result.success) return [];
	const { artboards, elements } = result.data;
	if (Array.isArray(artboards)) return artboards.flatMap((board) => rows(board));
	return Array.isArray(elements) ? elements : [];
}
export function planningInventory(input: Record<string, unknown>) {
	const scope = record.safeParse(input.applicationScope).data ?? {};
	const named = (value: unknown, key: string) =>
		rows(value).map((item) => {
			if (typeof item === 'string') return { selector: item, [key]: item };
			const entry = record.safeParse(item).data ?? {};
			return { ...entry, [key]: first(entry[key], entry.name, entry.label, entry.selector, key) };
		});
	return [input['DOM element inventory'], input.domElements, input.elements, input.manifest]
		.flatMap(rows)
		.concat(named(scope.actions, 'action'), named(scope.dataFields, 'field'));
}
export function inventoryItems(value: unknown) {
	const items = rows(value).flatMap((row, i) => {
		const result = record.safeParse(row);
		return result.success ? identify(result.data, i) : [];
	});
	return [...new Map(items.map((item) => [item.kind + ' ' + item.selector, item])).values()];
}
