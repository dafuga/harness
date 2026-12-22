// Only capabilities provided by the host can be selected. No transport, expressions or global state.
import { z } from 'zod';
import { checkPorts, identifier } from './compose';
import { queryResolver } from './access';
import type { Principal } from './contracts';
const name = z
	.string()
	.refine(
		(value) =>
			/^[A-Za-z][A-Za-z0-9_]*$/.test(value) && value !== 'constructor' && value !== 'prototype'
	);
const message = z.strictObject({ title: z.string().min(1), text: z.string().min(1) });
export const collectionSchema = z.strictObject({
	version: z.literal(1),
	page: name,
	layout: z.literal('collection'),
	source: z.literal('workspace'),
	query: z.strictObject({
		operation: name,
		inputs: z.array(name).min(1),
		select: z.array(name).min(1),
		preview: z.array(name).min(1)
	}),
	item: name,
	feedback: name,
	actions: z.strictObject({ open: name, retry: name }),
	states: z.strictObject({
		loading: z.strictObject({ text: z.string(), count: z.number().int().min(1).max(24) }),
		empty: message,
		error: message
	}),
	permissions: z.strictObject({
		read: z.literal('owner'),
		grant: z.string().min(1),
		fields: z.record(
			name,
			z.strictObject({
				label: z.string().min(1),
				grant: z.string().min(1),
				write: z.literal('never')
			})
		),
		write: z.tuple([]),
		outbound: z.tuple([])
	})
});
function pick<T>(entries: Record<string, T>, key: string): T {
	if (!Object.hasOwn(entries, identifier(key))) throw Error('Unregistered page binding ' + key);
	return entries[key]!;
}
// Session identity and granted capabilities come from the trusted host, never from a page request.
export function collection(raw: unknown, ports: readonly string[]) {
	const spec = collectionSchema.parse(raw);
	const { query, permissions } = spec;
	checkPorts(query.inputs, [...ports], [...ports]);
	for (const list of [query.inputs, query.select, query.preview])
		if (new Set(list).size !== list.length) throw Error('Duplicate query binding');
	const fields = (keys: string[]) => keys.map((key) => ({ key, ...pick(permissions.fields, key) }));
	const selected = fields(query.select);
	const preview = fields(query.preview);
	function allowed(actor: Principal, owner: string) {
		return (
			!!owner &&
			actor.actor === owner &&
			actor.owner === owner &&
			actor.workspace === query.operation &&
			actor.grants.includes(permissions.grant)
		);
	}
	function permits(actor: Principal | null) {
		return (
			!!actor &&
			allowed(actor, actor.owner) &&
			selected.every((field) => actor.grants.includes(field.grant))
		);
	}
	// Keep only declared own fields, including when the data came from an offline snapshot.
	function rows<T extends object>(actor: Principal | null, data: readonly T[]) {
		if (!permits(actor)) throw Error('Read denied');
		return data.map(
			(row) =>
				Object.fromEntries(
					selected.flatMap(({ key }) =>
						Object.hasOwn(row, key) ? [[key, row[key as keyof T]]] : []
					)
				) as Partial<T>
		);
	}
	function resolvePreview(owner: string) {
		return queryResolver(query.operation, preview, (actor) => allowed(actor, owner));
	}
	function bind<Item, Feedback>(host: {
		items: Record<string, Item>;
		messages: Record<string, Feedback>;
		open: Record<string, (id: string) => void>;
		retry: Record<string, (() => void) | undefined>;
	}) {
		return {
			Item: pick(host.items, spec.item),
			Message: pick(host.messages, spec.feedback),
			open: pick(host.open, spec.actions.open),
			retry: pick(host.retry, spec.actions.retry)
		};
	}
	return { spec, preview, permits, rows, resolvePreview, bind };
}
