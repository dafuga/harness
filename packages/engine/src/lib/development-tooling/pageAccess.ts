import { path as fieldPath, type Resources } from './recordSchema';
import { canView, type PageView, checkViewPermissions } from './pageViews';
import { routeTarget, requestEncoder } from './routeParameters';
import type { PageIdentity, PageSession, PageShares } from './pageAccess.types';
export type { PageIdentity, PageSession, PageShares } from './pageAccess.types';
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
	writeFields: z.record(key, z.array(fieldPath).min(1).refine(uniqueNames)).default({}),
	records: z.array(recordGrant).refine(uniqueNames).default([])
});
const schema = z.strictObject({
	version: z.literal(1),
	default: z.literal('deny'),
	pages: z.record(pageId, page),
	roles: z.record(
		key,
		z.union([
			z.literal('all'),
			z.record(
				pageId,
				z.union([z.literal('all'), z.array(z.union([key, recordGrant])).refine(uniqueNames)])
			)
		])
	)
});
const request = z.strictObject({ page: pageId });
const shareChange = z.strictObject({
	action: z.enum(['grant', 'revoke']),
	recipient: z
		.string()
		.min(1)
		.max(255)
		.regex(/^[^\s\u0000-\u001f\u007f]+$/)
});

export function projectFields<T extends object>(source: T, fields: readonly string[]) {
	return Object.fromEntries(
		fields
			.filter((field) => Object.hasOwn(source, field))
			.map((field) => [field, source[field as keyof T]])
	) as Partial<T>;
}
// Compile project-owned JSON once on the server. The host supplies current roles for the verified session.
// Hosts resolve identity and record ownership. The wire request may only choose a page.
export function pageAccess(
	raw: unknown,
	available: readonly string[],
	operations: Record<string, { method: string }> = {},
	database: readonly { collection: string; field: string }[] = [],
	views: Record<string, PageView> = {},
	resources: Resources = {}
) {
	const { pages, roles } = schema.parse(raw);
	// Apply the same resource policy on every page that reaches one of its registered operations.
	const restrictions = new Map<string, string[]>();
	for (const source of Object.values(resources)) {
		if (source.roles.some((role) => !Object.hasOwn(roles, role)))
			throw Error('Unknown resource role');
		for (const op of new Set([source.read, ...Object.values(source.write)])) {
			if (
				!Object.hasOwn(operations, op) ||
				operations[op]!.method !== (op === source.read ? 'GET' : 'POST') ||
				restrictions.has(op)
			)
				throw Error('Invalid or ambiguous resource operation ' + op);
			restrictions.set(op, source.roles);
		}
	}
	for (const rule of Object.values(pages)) {
		for (const op of Object.keys(rule.writeFields)) {
			if (!rule.write.includes(op)) throw Error('Missing field write grant ' + op);
		}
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
	for (const rules of Object.values(roles)) {
		if (rules === 'all') continue;
		for (const [id, fields] of Object.entries(rules)) {
			if (
				!Object.hasOwn(pages, id) ||
				(fields !== 'all' &&
					!fields.every((field) =>
						[
							...pages[id]!.read,
							...pages[id]!.queries,
							...pages[id]!.write,
							...pages[id]!.records
						].includes(field)
					))
			)
				throw Error('Role exceeds page policy ' + id);
		}
	}
	function grantsFor(id: string, assigned: readonly string[]) {
		if (!Object.hasOwn(pages, id)) return null;
		if (Object.hasOwn(views, id) && !canView(views[id]!.permission, assigned)) return null;
		return roleGrants(id, assigned);
	}
	// A share can admit the page. It cannot increase the recipient's underlying data permissions.
	function roleGrants(id: string, assigned: readonly string[]) {
		const rule = pages[id]!;
		const grants = new Set<string>();
		let all = false;
		let matched = false;
		for (const name of assigned) {
			if (!Object.hasOwn(roles, name)) continue;
			const role = roles[name]!;
			if (role !== 'all' && !Object.hasOwn(role, id)) continue;
			matched = true;
			const permissions = role === 'all' ? role : role[id]!;
			if (permissions === 'all') all = true;
			else for (const item of permissions) grants.add(item);
		}
		if (!matched) return null;
		const allowed = (set: string[]) =>
			set.filter(
				(item) =>
					(all || grants.has(item)) &&
					(!restrictions.has(item) || restrictions.get(item)!.some((r) => assigned.includes(r)))
			);
		return {
			page: id,
			read: allowed(rule.read),
			queries: allowed(rule.queries),
			write: allowed(rule.write),
			records: allowed(rule.records)
		};
	}
	function authorize(input: unknown, identity: PageIdentity | null) {
		const result = request.safeParse(input);
		if (!result.success || !identity?.actor || identity.actor !== identity.owner) return null;
		const grants = grantsFor(result.data.page, identity.roles ?? []);
		return grants && { ...grants, actor: identity.actor };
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
	function isPageQuery(id: string, operation: string) {
		return (
			!restrictions.has(operation) &&
			Object.hasOwn(pages, id) &&
			pages[id]!.queries.includes(operation)
		);
	}
	function checkVisibility(publicReads: Record<string, string[]>) {
		for (const [id, view] of Object.entries(views)) {
			if (!Object.hasOwn(pages, id)) throw Error('Missing page policy ' + id);
			checkViewPermissions(view, roles, publicReads[id] ?? []);
		}
	}
	// A field-bound operation accepts exactly one permitted scalar leaf.
	async function allowsBody(id: string, operation: string, request: Request) {
		const fields = pages[id]?.writeFields[operation];
		if (!fields) return true;
		const input: unknown = await request
			.clone()
			.json()
			.catch(() => undefined);
		let value = input;
		const parts: string[] = [];
		while (value !== null && typeof value === 'object') {
			const entries = Object.entries(value);
			if (Array.isArray(value) || entries.length !== 1 || parts.length >= 10) return false;
			const [name, next] = entries[0]!;
			if (name.includes('.')) return false;
			parts.push(name);
			value = next;
		}
		return value !== undefined && fields.includes(parts.join('.'));
	}
	function shareable(id: string) {
		return Object.hasOwn(pages, id) && Object.hasOwn(views, id) && views[id]!.sharing === 'view';
	}
	async function sharedWith(id: string, identity: PageIdentity, store?: PageShares) {
		if (
			!store ||
			!shareable(id) ||
			!identity.actor ||
			identity.actor !== identity.owner ||
			identity.actor === store.owner ||
			canView(views[id]!.permission, identity.roles ?? [])
		)
			return false;
		return store.has(id, identity.actor);
	}
	async function sharedQuery(
		id: string,
		operation: string,
		identity: PageIdentity,
		store?: PageShares
	) {
		if (
			!shareable(id) ||
			!Object.values(views[id]!.queries).some((q) => q.operation === operation) ||
			!roleGrants(id, identity.roles ?? [])?.queries.includes(operation)
		)
			return false;
		return sharedWith(id, identity, store);
	}
	async function changeShare(
		id: string,
		identity: PageIdentity,
		body: unknown,
		store?: PageShares
	) {
		if (
			!store ||
			!shareable(id) ||
			identity.actor !== store.owner ||
			!authorize({ page: id }, identity)
		)
			return false;
		const parsed = shareChange.safeParse(body);
		if (!parsed.success || parsed.data.recipient === identity.actor) return false;
		await store.set(id, parsed.data.recipient, parsed.data.action === 'grant');
		return true;
	}
	return {
		allowsBody,
		authorize,
		query,
		isPageQuery,
		grantsFor,
		checkVisibility,
		sharedWith,
		sharedQuery,
		changeShare
	};
}

// Only fixed, host-registered routes can be expressed on the wire. No caller supplies a URL.
export function pageOperations(raw: unknown) {
	const { decode, encode } = compileRoutes(raw);
	return { decode, encode };
}
function compileRoutes(raw: unknown) {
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
		const parsed = routeTarget(route, rest);
		if (!parsed) return null;
		const { target, query } = parsed;
		// A literal path such as /imports must not be addressable via a less specific parameter.
		if (
			target !== route.path &&
			Object.values(routes).some((r) => r.method === method && r.path === target)
		)
			return null;
		return { page, operation, target: target + (query.size ? '?' + query : '') };
	}
	return { routes, decode, encode: requestEncoder(routes, decode) };
}

// Resolve identity inside each request. Never hydrate a reply for another account or page.
export async function serverPage<
	S extends { actor: { id: string } | null },
	T extends {
		granted: boolean;
		actorId?: string;
		page?: string;
	}
>(
	page: string,
	session: () => Promise<S>,
	read: (page: string) => Promise<T>,
	allowSnapshot: (actor: string) => boolean = () => true
) {
	const status = await session();
	const actor = status.actor?.id;
	if (!actor || !pageId.safeParse(page).success || !allowSnapshot(actor))
		return { status, page, home: null };
	const result = await read(page);
	const home = result.granted && result.actorId === actor && result.page === page ? result : null;
	return { status, page, home };
}

// A platform comes from the host's verified session, never from wire parameters.
const executionSchema = z.strictObject({
	endpoint: z.string().regex(/^\/api\/[a-z][a-z0-9-]*(?:\/[a-z][a-z0-9-]*)*$/),
	platforms: z.record(key, z.union([z.literal('all'), columns])),
	publicReads: z.record(pageId, columns).default({}),
	requiredQuery: z.record(key, z.record(key, z.string().max(2048))).default({})
});

export function pageGateway(
	raw: unknown,
	operations: unknown,
	access: ReturnType<typeof pageAccess>
) {
	const { endpoint, platforms, publicReads, requiredQuery } = executionSchema.parse(raw);
	access.checkVisibility(publicReads);
	const { decode, routes } = compileRoutes(operations);
	if (Object.hasOwn(routes, 'sharePage')) throw Error('Reserved page operation sharePage');
	const platformAllows = (platform: string, operation: string) => {
		if (!Object.hasOwn(platforms, platform)) return false;
		const allowed = platforms[platform]!;
		return allowed === 'all' || allowed.includes(operation);
	};
	for (const names of Object.values(platforms)) {
		if (names !== 'all')
			for (const name of names)
				if (name !== 'sharePage' && !Object.hasOwn(routes, name))
					throw Error('Unknown platform operation ' + name);
	}
	for (const [page, names] of Object.entries(publicReads))
		for (const name of names)
			if (!access.isPageQuery(page, name) || routes[name]?.method !== 'GET')
				throw Error('Invalid public query ' + name);
	for (const [name, values] of Object.entries(requiredQuery)) {
		const route = routes[name];
		if (!route || !Object.keys(values).every((k) => route.query.includes(k)))
			throw Error('Invalid required query ' + name);
	}
	async function handle(
		request: Request,
		resolve: (request: Request) => Promise<PageSession | null>,
		send: typeof fetch,
		shares?: PageShares
	) {
		const url = new URL(request.url);
		if (url.pathname !== endpoint) return null;
		const read = request.method === 'GET';
		if (
			!read &&
			(request.headers.get('origin') !== url.origin ||
				request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
		)
			return null;
		if (url.searchParams.get('operation') === 'sharePage') {
			const id = url.searchParams.get('page');
			if (request.method !== 'POST' || !id || url.searchParams.size !== 2 || !shares) return null;
			const session = await resolve(request);
			if (
				!session ||
				session.actor !== shares.owner ||
				!platformAllows(session.platform, 'sharePage')
			)
				return null;
			const body = await request.text();
			if (body.length > 1024 || !(await access.changeShare(id, session, JSON.parse(body), shares)))
				return null;
			return Response.json({ ok: true }, { headers: { 'Cache-Control': 'private, no-store' } });
		}
		const route = decode(url.searchParams, request.method);
		if (!route) return null;
		const { page, operation } = route;
		const target = new URL(route.target, url.origin);
		if (target.origin !== url.origin || target.pathname === endpoint) return null;
		for (const [key, value] of Object.entries(requiredQuery[operation] ?? {}))
			if (target.searchParams.get(key) !== value) return null;
		if (!publicReads[page]?.includes(operation)) {
			const session = await resolve(request);
			if (!session || !platformAllows(session.platform, operation)) return null;
			const grants = access.authorize({ page }, session);
			if (!grants || !(read ? grants.queries : grants.write).includes(operation)) {
				if (
					!read ||
					url.searchParams.size !== 2 ||
					!(await access.sharedQuery(page, operation, session, shares))
				)
					return null;
			}
		}
		if (!read && !(await access.allowsBody(page, operation, request))) return null;
		const response = await send(new Request(target, request), { redirect: 'manual' });
		if (response.status >= 300 && response.status < 400) return null;
		const headers = new Headers(response.headers);
		headers.set('Cache-Control', 'private, no-store');
		return new Response(response.body, { status: response.status, headers });
	}
	return { handle };
}

export function pageClient(raw: unknown, operations: unknown) {
	const { endpoint } = executionSchema.parse(raw);
	const { encode } = pageOperations(operations);
	return (page: string, send: typeof fetch = fetch) => {
		return (async (input: string | URL | Request, init?: RequestInit) => {
			if (typeof input !== 'string') throw Error('Page requests must name a registered resource');
			const params = encode(page, init?.method ?? 'GET', input);
			return send(endpoint + '?' + params, {
				...init,
				credentials: 'same-origin',
				redirect: 'error',
				cache: 'no-store'
			});
		}) as typeof fetch;
	};
}
