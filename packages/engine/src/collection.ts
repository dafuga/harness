// Only capabilities provided by the host can be selected. No transport, expressions or global state.
import { z } from 'zod';
import { checkPorts, identifier } from './compose';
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
	query: z.record(name, name),
	factory: name,
	steps: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/)).min(1),
	item: name,
	feedback: name,
	actions: z.strictObject({ open: name, retry: name }),
	states: z.strictObject({
		loading: z.strictObject({ text: z.string(), count: z.number().int().min(1).max(24) }),
		empty: message,
		error: message
	}),
	permissions: z.strictObject({
		read: z.literal('workspace'),
		write: z.tuple([]),
		outbound: z.tuple([])
	})
});
function pick<T>(entries: Record<string, T>, key: string): T {
	if (!Object.hasOwn(entries, identifier(key))) throw Error('Unregistered page binding ' + key);
	return entries[key]!;
}
export function collection<Input extends object, Result>(
	raw: unknown,
	registry: Record<string, (input: Input) => Result>,
	ports: readonly (keyof Input & string)[]
) {
	const spec = collectionSchema.parse(raw);
	const run = pick(registry, spec.factory);
	checkPorts(Object.keys(spec.query), [...ports], [...ports]);
	// Only approved, type-compatible named inputs may cross into this factory.
	for (const port of ports)
		if (spec.query[port] !== port) throw Error('Invalid source for ' + port);
	function project(source: Input) {
		return run(Object.fromEntries(ports.map((port) => [port, source[port]])) as Input);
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
	return { spec, project, bind };
}
