import { z } from 'zod';
import {
	canView,
	fieldBindings,
	publicSourcesAllowed,
	type PageView,
	type PageBindings,
	type PageIO,
	type ViewState
} from './pageViews';
export * from './pageViews';

function valueAt(input: unknown, key: string) {
	let value = input;
	for (const part of key.split('.')) {
		if (!value || typeof value !== 'object' || !Object.hasOwn(value, part))
			throw Error('Unavailable page field ' + key);
		value = (value as Record<string, unknown>)[part];
	}
	return value;
}
const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const revision = z.number().int().nonnegative().nullable();
const row = z.object({ revision, data: z.record(z.string(), scalar) });
function recordQuery(page: string, plan: PageBindings, key: string) {
	const { collection, id } = plan.records[key]!;
	return { page, collection, id };
}
export async function loadView(page: string, plan: PageBindings, io: PageIO) {
	const data: ViewState = {};
	await Promise.all([
		...Object.entries(plan.queries).map(async ([name, { operation, select }]) => {
			const result = await io({ page, operation });
			data[name] = Object.fromEntries(
				Object.entries(select).map(([k, v]) => [k, valueAt(result, v)])
			);
		}),
		...Object.entries(plan.records).map(async ([name, { fields }]) => {
			const found = row.parse(await io(recordQuery(page, plan, name)));
			data[name] = Object.fromEntries(
				Object.entries(fields).map(([k, v]) => [k, found.data[v] ?? null])
			);
			data[name]!.$revision = found.revision;
		})
	]);
	return data;
}

// Only named scalar leaves cross the wire. Never serialize the event, view model or local store.
export function pageActions(page: string, plan: PageBindings, io: PageIO) {
	const actions =
		'layout' in plan ? { ...plan.actions, ...fieldBindings(plan as PageView) } : plan.actions;
	return async (name: string, event: unknown, data: ViewState) => {
		if (!Object.hasOwn(actions, name)) throw Error('Unknown page action');
		const a = actions[name]!;
		if ('local' in a) return { local: { [a.local]: scalar.parse(event) } };
		const read = (source: string) => scalar.parse(valueAt({ event, data }, source));
		if ('share' in a) {
			if (!('sharing' in plan) || plan.sharing !== 'view') throw Error('Page sharing is disabled');
			return {
				reply: await io(
					{ page, operation: 'sharePage' },
					{ action: a.share, recipient: read(a.recipient) }
				)
			};
		}
		if ('record' in a) {
			const changes = Object.fromEntries(Object.entries(a.changes).map(([k, v]) => [k, read(v)]));
			const expected = revision.parse(data[a.record]?.$revision);
			const reply = await io(recordQuery(page, plan, a.record), { revision: expected, changes });
			z.object({ applied: z.literal(true) }).parse(reply);
			return { data: await loadView(page, plan, io) };
		}
		const body: Record<string, unknown> = {};
		for (const [key, source] of Object.entries(a.body)) {
			const parts = key.split('.');
			const last = parts.pop()!;
			let target = body;
			for (const part of parts) {
				target[part] ??= {};
				target = target[part] as Record<string, unknown>;
			}
			target[last] = read(source);
		}
		const reply = await io({ page, operation: a.operation }, body);
		if (!a.refresh) return { reply };
		const query = plan.queries[a.refresh]!;
		const next = await loadView(
			page,
			{ ...plan, queries: { [a.refresh]: query }, records: {} },
			io
		);
		return { data: { ...data, ...next } };
	};
}

// Public pages use only explicitly published reads. Never hydrate a private snapshot into a guest view.
export async function renderViewData(
	page: string,
	plan: PageView,
	roles: readonly string[] | null,
	granted: boolean,
	publicReads: readonly string[],
	io: PageIO,
	shared = false
) {
	if (!canView(plan.permission, roles)) {
		if (
			!shared ||
			!roles ||
			plan.sharing !== 'view' ||
			plan.shell ||
			Object.keys(plan.records).length
		)
			return null;
		return loadView(page, plan, io);
	}
	if (plan.permission !== 'public') return granted ? loadView(page, plan, io) : null;
	return publicSourcesAllowed(plan, publicReads) ? loadView(page, plan, io) : null;
}
