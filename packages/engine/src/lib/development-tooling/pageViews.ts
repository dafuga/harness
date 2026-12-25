import { z } from 'zod';
import { identifier, path } from './recordSchema';
import type { View } from './contracts';
import { workspaceView } from './workspaceViews';

const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const fields = z.record(path, path);
const record = z.strictObject({
	collection: identifier,
	id: z.string().regex(/^[a-zA-Z0-9_-]{1,150}$/),
	fields: z.record(identifier, path)
});
const action = z.union([
	z.strictObject({ local: identifier }),
	z.strictObject({ record: identifier, changes: fields }),
	z.strictObject({ operation: identifier, body: fields, refresh: identifier.optional() })
]);
const node: z.ZodType<View> = z.lazy(() =>
	z.strictObject({
		component: identifier,
		props: z.record(identifier, path).optional(),
		slots: z.record(identifier, z.array(node)).optional(),
		when: path.optional(),
		each: z.strictObject({ from: path, key: path, group: identifier.optional() }).optional()
	})
);
const binding = z.strictObject({
	local: z.record(identifier, scalar).default({}),
	queries: z
		.record(
			identifier,
			z.strictObject({
				operation: identifier,
				select: z.record(identifier, path)
			})
		)
		.default({}),
	records: z.record(identifier, record).default({}),
	actions: z.record(identifier, action)
});
const view = binding.extend({
	name: z.string().regex(/^[A-Z][a-zA-Z0-9]+Page$/),
	copy: z.record(identifier, z.json()).default({}),
	layout: z.array(node).min(1)
});
export const viewCatalog = z.strictObject({
	version: z.literal(1),
	pages: z.record(identifier, view),
	workspace: z.record(identifier, workspaceView).default({}),
	bindings: z.record(identifier, binding).default({})
});
// One file per page, named by its page id. A file without a layout only lends actions to a
// hand-written page.
export function viewFiles(files: Record<string, unknown>) {
	const pages: Record<string, unknown> = {},
		workspace: Record<string, unknown> = {},
		bindings: Record<string, unknown> = {};
	for (const [id, file] of Object.entries(files)) {
		if ((file as { host?: unknown } | null)?.host === 'workspace') workspace[id] = file;
		else {
			const { version, ...plan } = file as Record<string, unknown>;
			if (version !== 1) throw Error('Unknown page file version ' + id);
			(Object.hasOwn(plan, 'layout') ? pages : bindings)[id] = plan;
		}
	}
	return viewCatalog.parse({ version: 1, pages, workspace, bindings });
}
export type PageBindings = z.infer<typeof binding>;
export type PageView = z.infer<typeof view>;
export type ViewState = Record<string, Record<string, unknown>>;
export type PageIO = (query: Record<string, string>, body?: object) => Promise<unknown>;

function requireKey(items: object, name: string) {
	if (!Object.hasOwn(items, name)) throw Error('Unknown page binding ' + name);
}
function checkSource(plan: PageBindings, source: string, outbound = false) {
	const [root, key, field, ...tail] = source.split('.');
	if (outbound && root === 'event') return;
	if (!key || tail.length) throw Error('Invalid binding ' + source);
	if (root === 'data' && field) {
		if (Object.hasOwn(plan.records, key)) return requireKey(plan.records[key]!.fields, field);
		requireKey(plan.queries, key);
		return requireKey(plan.queries[key]!.select, field);
	}
	if (!outbound && !field) {
		if (root === 'actions') return requireKey(plan.actions, key);
		if (root === 'local') return requireKey(plan.local, key);
		if (root === 'copy' && 'copy' in plan) return requireKey(plan.copy as object, key);
	}
	throw Error('Invalid binding ' + source);
}

// Check the project's maximum grants at plan time. Session and field checks still run per request.
export function checkBindings(
	plan: PageBindings,
	grants: {
		queries: readonly string[];
		write: readonly string[];
		records?: readonly string[];
	}
) {
	const permit = (names: readonly string[] | undefined, key: string) => {
		if (!names?.includes(key)) throw Error('Missing page grant ' + key);
	};
	for (const query of Object.values(plan.queries)) permit(grants.queries, query.operation);
	for (const [key, spec] of Object.entries(plan.records)) {
		if (Object.hasOwn(plan.queries, key)) throw Error('Duplicate page source ' + key);
		for (const field of Object.values(spec.fields))
			permit(grants.records, 'read.' + spec.collection + '.' + field);
	}
	for (const a of Object.values(plan.actions)) {
		if ('local' in a) {
			requireKey(plan.local, a.local);
			continue;
		}
		if ('operation' in a) {
			permit(grants.write, a.operation);
			if (a.refresh) requireKey(plan.queries, a.refresh);
			const names = Object.keys(a.body);
			if (names.some((k) => names.some((p) => k.startsWith(p + '.'))))
				throw Error('Overlapping body fields');
		} else {
			requireKey(plan.records, a.record);
			for (const field of Object.keys(a.changes))
				permit(grants.records, 'write.' + plan.records[a.record]!.collection + '.' + field);
		}
		for (const source of Object.values('body' in a ? a.body : a.changes))
			checkSource(plan, source, true);
	}
}

export function viewComponents(plan: PageView) {
	const names = new Set<string>();
	function visit(nodes: View[], row = false) {
		for (const n of nodes) {
			names.add(n.component);
			if (n.each && !row) checkSource(plan, n.each.from);
			if (!row && !n.each) {
				for (const source of Object.values(n.props ?? {})) checkSource(plan, source);
				if (n.when) checkSource(plan, n.when);
			}
			for (const children of Object.values(n.slots ?? {})) visit(children, row || !!n.each);
		}
	}
	visit(plan.layout);
	return [...names];
}
