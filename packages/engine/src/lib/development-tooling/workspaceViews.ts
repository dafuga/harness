// Pages shown inside the signed-in workspace. One strict schema for the whole file.
import { z } from 'zod';
import { identifier, path } from './recordSchema';
import { condition, scalar, value } from './pageValues';
import type { PageNode } from './workspaceViews.types';
export type { PageModule, PageNode, WorkspaceRules } from './workspaceViews.types';

const target = z.string().regex(/^[a-zA-Z]\w*\.[a-zA-Z]\w*$/);
const outbound = z.record(path, z.union([path, z.strictObject({ literal: scalar })]));
const shared = {
	when: condition.optional(),
	failure: z.string().min(1).optional(),
	then: z.array(identifier).min(1).optional()
};
const action = z.union([
	z.strictObject({ local: identifier, to: value.optional(), ...shared }),
	z.strictObject({ form: target, ...shared }),
	z.strictObject({ reset: identifier, ...shared }),
	z.strictObject({ navigate: identifier, ...shared }),
	z.strictObject({ call: target, with: z.record(identifier, value).optional(), ...shared }),
	z.strictObject({
		operation: identifier,
		body: outbound,
		refresh: z.array(identifier).min(1).optional(),
		reply: target.optional(),
		...shared
	})
]);
const select = z.union([
	path,
	z.strictObject({ from: path, optional: z.literal(true) }),
	z.strictObject({ from: path, rows: z.record(identifier, path) })
]);
const query = z.strictObject({
	operation: identifier,
	args: z.record(identifier, z.string().max(2048)).optional(),
	select: z.record(identifier, select),
	fallback: z.record(z.string().regex(/^[a-z][a-z-]*$/), z.record(identifier, z.json())).optional()
});
const node: z.ZodType<PageNode> = z.lazy(() =>
	z.strictObject({
		component: identifier,
		props: z.record(identifier, value).optional(),
		slots: z.record(identifier, z.array(node)).optional(),
		when: condition.optional(),
		each: z
			.strictObject({ from: path, key: path, as: identifier, group: identifier.optional() })
			.optional()
	})
);
export const workspaceView = z.strictObject({
	version: z.literal(1),
	host: z.literal('workspace'),
	name: z.string().regex(/^[A-Z][a-zA-Z0-9]+Page$/),
	styles: z.array(z.string().regex(/^[a-z0-9-]+(?:\/[a-z0-9-]+)*\.css$/)).default([]),
	copy: z.record(identifier, z.json()).default({}),
	local: z.record(identifier, scalar).default({}),
	forms: z.record(identifier, z.record(identifier, scalar)).default({}),
	modules: z.array(identifier).default([]),
	queries: z.record(identifier, query).default({}),
	values: z.record(identifier, value).default({}),
	actions: z.record(identifier, action).default({}),
	layout: z.array(node).min(1)
});
export type WorkspaceView = z.infer<typeof workspaceView>;
export type WorkspaceAction = WorkspaceView['actions'][string];
export type WorkspaceQuery = WorkspaceView['queries'][string];
