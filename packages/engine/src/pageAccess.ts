import { z } from 'zod';

const key = z
	.string()
	.regex(/^[a-zA-Z][a-zA-Z0-9_]*$/)
	.refine((k) => !Object.hasOwn(Object.prototype, k) && k !== 'prototype');
// The Prototype screen is a literal route, never a record field or property path.
const pageId = z.union([key, z.literal('prototype')]);
const columns = z.array(key).refine((fields) => new Set(fields).size === fields.length);
const recordGrant = z
	.string()
	.regex(/^(read|write)\.[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+$/);
const uniqueNames = (v: string[]) => new Set(v).size === v.length;
const page = z.strictObject({
	read: columns,
	queries: columns.default([]),
	write: columns,
	records: z.array(recordGrant).refine(uniqueNames).default([])
});
const schema = z.strictObject({
	version: z.literal(1),
	default: z.literal('deny'),
	pages: z.record(pageId, page),
	users: z.record(
		z.string().min(1),
		z.record(pageId, z.array(z.union([key, recordGrant])).refine(uniqueNames))
	)
});
const request = z.strictObject({ page: pageId });
export type PageIdentity = { actor: string; owner: string };
export function projectFields<T extends object>(source: T, fields: readonly string[]) {
	return Object.fromEntries(
		fields
			.filter((field) => Object.hasOwn(source, field))
			.map((field) => [field, source[field as keyof T]])
	) as Partial<T>;
}
// Compile project-owned JSON once on the server. A user entry is a complete allowlist.
// Hosts resolve identity and record ownership. The wire request may only choose a page.
export function pageAccess(
	raw: unknown,
	available: readonly string[],
	operations: Record<string, { method: string }> = {},
	database: readonly { collection: string; field: string }[] = []
) {
	const { pages, users } = schema.parse(raw);
	for (const rule of Object.values(pages)) {
		for (const grant of rule.records)
			if (
				!database.some((f) => f.collection + '.' + f.field === grant.slice(grant.indexOf('.') + 1))
			)
				throw Error('Unknown record field ' + grant);
		for (const op of [...rule.queries, ...rule.write]) {
			if (
				!Object.hasOwn(operations, op) ||
				(operations[op]!.method === 'GET') !== rule.queries.includes(op) ||
				rule.write.includes(op) === rule.queries.includes(op) ||
				available.includes(op)
			)
				throw Error('Invalid page operation ' + op);
		}
		for (const field of rule.read)
			if (!available.includes(field)) throw Error('Unregistered source ' + field);
	}
	for (const rules of Object.values(users))
		for (const [id, fields] of Object.entries(rules)) {
			if (
				!Object.hasOwn(pages, id) ||
				!fields.every((field) =>
					[
						...pages[id]!.read,
						...pages[id]!.queries,
						...pages[id]!.write,
						...pages[id]!.records
					].includes(field)
				)
			)
				throw Error('User exceeds page policy ' + id);
		}
	function authorize(input: unknown, identity: PageIdentity | null) {
		const result = request.safeParse(input);
		if (!result.success || !identity?.actor || identity.actor !== identity.owner) return null;
		const id = result.data.page;
		if (!Object.hasOwn(pages, id)) return null;
		const rule = pages[id]!;
		const overrides = Object.hasOwn(users, identity.actor) ? users[identity.actor] : undefined;
		if (overrides && !Object.hasOwn(overrides, id)) return null;
		const allowed = (set: string[]) =>
			set.filter((item) => !overrides || overrides[id]!.includes(item));
		return {
			page: id,
			actor: identity.actor,
			read: allowed(rule.read),
			queries: allowed(rule.queries),
			write: allowed(rule.write),
			records: allowed(rule.records)
		};
	}
	async function query<T extends object>(
		input: unknown,
		identity: PageIdentity | null,
		load: (owner: string) => Promise<T | null>
	) {
		const access = authorize(input, identity);
		if (!access) return null;
		const row = access.read.length ? await load(access.actor) : null;
		return { access, data: row ? projectFields(row, access.read) : null };
	}
	return { authorize, query };
}

// Only fixed, host-registered routes can be expressed on the wire. No caller supplies a URL.
export function pageOperations(raw: unknown) {
	const routes = z
		.record(
			key,
			z.strictObject({
				method: z.enum(['GET', 'POST', 'DELETE']),
				path: z
					.string()
					.regex(/^\/api\/(?:[a-z][a-z0-9-]*|:[a-zA-Z]+)(?:\/(?:[a-z][a-z0-9-]*|:[a-zA-Z]+))*$/),
				query: columns
			})
		)
		.parse(raw);
	const valid = (s: string) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.:-]{0,255}$/.test(s);
	function decode(params: URLSearchParams, method: string) {
		const page = params.get('page'),
			operation = params.get('operation');
		if (!pageId.safeParse(page).success || !page || !operation || !Object.hasOwn(routes, operation))
			return null;
		const route = routes[operation]!;
		if (route.method !== method) return null;
		const rest = new URLSearchParams(params);
		if ([...rest.keys()].some((name) => rest.getAll(name).length !== 1)) return null;
		rest.delete('page');
		rest.delete('operation');
		const path = [];
		for (const part of route.path.split('/')) {
			if (!part.startsWith(':')) {
				path.push(part);
				continue;
			}
			const name = 'arg.' + part.slice(1),
				value = rest.get(name);
			if (!value || !valid(value)) return null;
			path.push(encodeURIComponent(value));
			rest.delete(name);
		}
		const query = new URLSearchParams();
		for (const name of route.query) {
			const value = rest.get('q.' + name);
			if (value === null) continue;
			if (value.length > 2048) return null;
			query.set(name, value);
			rest.delete('q.' + name);
		}
		if (rest.size) return null;
		const target = path.join('/');
		// A literal path such as /imports must not be addressable via a less specific parameter.
		if (
			target !== route.path &&
			Object.values(routes).some((r) => r.method === method && r.path === target)
		)
			return null;
		return { page, operation, target: target + (query.size ? '?' + query : '') };
	}
	function encode(page: string, method: string, address: string) {
		if (!address.startsWith('/api/') || address.includes('#')) throw Error('Invalid page request');
		const url = new URL(address, 'https://local.invalid');
		const path = url.pathname.split('/');
		for (const [operation, route] of Object.entries(routes)) {
			if (route.method !== method) continue;
			const template = route.path.split('/');
			const params = new URLSearchParams({ page, operation });
			if (
				template.length !== path.length ||
				!template.every((part, index) => {
					if (!part.startsWith(':')) return part === path[index];
					params.set('arg.' + part.slice(1), decodeURIComponent(path[index]!));
					return true;
				})
			)
				continue;
			for (const [k, v] of url.searchParams) params.append('q.' + k, v);
			if (decode(params, method)) return params;
		}
		throw Error('Unregistered page request');
	}
	return { decode, encode };
}

// Resolve identity inside each request. Never hydrate a reply for another account or page.
export async function serverPage<
	S extends { actor: { id: string } | null },
	T extends {
		granted: boolean;
		actorId?: string;
		page?: string;
	}
>(page: string, session: () => Promise<S>, read: (page: string) => Promise<T>) {
	const status = await session();
	const actor = status.actor?.id;
	if (!actor || !pageId.safeParse(page).success) return { status, page, home: null };
	const result = await read(page);
	const home = result.granted && result.actorId === actor && result.page === page ? result : null;
	return { status, page, home };
}
