import { z } from 'zod';

const key = z
	.string()
	.regex(/^[a-zA-Z][a-zA-Z0-9_]*$/)
	.refine((k) => !Object.hasOwn(Object.prototype, k) && k !== 'prototype');
// The Prototype screen is a literal route, never a record field or property path.
const pageId = z.union([key, z.literal('prototype')]);
const columns = z.array(key).refine((fields) => new Set(fields).size === fields.length);
const page = z.strictObject({ read: columns, write: z.tuple([]) });
const schema = z.strictObject({
	version: z.literal(1),
	default: z.literal('deny'),
	pages: z.record(pageId, page),
	users: z.record(z.string().min(1), z.record(pageId, columns))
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
export function pageAccess(raw: unknown, available: readonly string[]) {
	const { pages, users } = schema.parse(raw);
	for (const rule of Object.values(pages)) {
		for (const field of rule.read)
			if (!available.includes(field)) throw Error('Unregistered source ' + field);
	}
	for (const rules of Object.values(users))
		for (const [id, fields] of Object.entries(rules)) {
			if (!Object.hasOwn(pages, id) || !fields.every((field) => pages[id]!.read.includes(field)))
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
		const read = overrides ? overrides[id]! : rule.read;
		return { page: id, actor: identity.actor, read: [...read], write: [] as never[] };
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
