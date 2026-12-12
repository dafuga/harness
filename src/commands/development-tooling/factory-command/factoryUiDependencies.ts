// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { verifyUiMounts } from './factoryUiDependencySource';

export const text = z.string().refine((value) => value.trim().length > 0);
export const names = z.array(text).refine((values) => new Set(values).size === values.length);
export const component = z.object({
	path: text.optional(),
	componentName: text.optional(),
	content: text.optional(),
	description: z.string().optional(),
	sharedDependencies: names.optional()
});
export const uiPlan = z.object({
	schemaVersion: z.literal(1),
	applicationScope: z.unknown().optional(),
	integration: z.unknown().optional(),
	item: text.optional(),
	name: text,
	parts: names,
	sections: z.array(component.extend({ id: text })),
	shared: z.array(component.extend({ name: text }))
});
const root = z.string().regex(/^(?:packages\/[\w-]+\/)?src$/);
const scopeSchema = z.object({
	page: text,
	appRoot: root,
	targetPaths: names,
	routePath: text,
	entryPath: text,
	mount: text
});
const integration = z.object({ routePath: text, entryPath: text, viewPath: text, mount: text });

function reject(): never {
	throw Object.assign(new Error('Unknown or ambiguous UI dependency'), {
		code: 'INVALID_BUILD_REQUEST'
	});
}

function targetScope(plan: z.infer<typeof uiPlan>, path: string) {
	const result = scopeSchema.safeParse(plan.applicationScope);
	if (!result.success) reject();
	const scope = result.data;
	const paths = new Set(plan.sections.map((s) => s.path));
	if (paths.size !== scope.targetPaths.length || scope.targetPaths.some((p) => !paths.has(p)))
		reject();
	if (
		scope.page !== plan.name ||
		!scope.targetPaths.includes(path) ||
		!path.startsWith(scope.appRoot + '/')
	)
		reject();
	return scope;
}

function readMounts(
	plan: z.infer<typeof uiPlan>,
	path: string,
	targets: Map<string, string>,
	read: (file: string) => string
) {
	const scope = targetScope(plan, path);
	verifyIntegration(plan.integration, scope, path);
	const mentioned = new Set(scope.mount.split(/[^A-Za-z0-9_]+/));
	for (const name of targets.keys()) if (!mentioned.has(name)) reject();
	verifyUiMounts(scope, targets, read);
}

/** Resolve references only. The settled parts remain the sole source of write targets. */
export function dependencyGuard(
	plan: z.infer<typeof uiPlan>,
	resolve: (name: string, declared?: string) => string,
	read: (file: string) => string,
	files: ReadonlyMap<string, string>
) {
	const shared = new Set(plan.shared.map((row) => row.name));
	return (part: string, path: string, dependencies: string[]) => {
		const external = new Map<string, string>();
		for (const name of dependencies) {
			const matches = plan.sections.filter((row) => row.componentName === name || row.id === name);
			if (name === part || matches.length + Number(shared.has(name)) > 1) reject();
			if (
				navigation(
					plan,
					{ name, part, path, count: matches.length + Number(shared.has(name)) },
					files,
					read
				)
			)
				continue;
			if (shared.has(name)) continue;
			if (!plan.sections.some((s) => s.id === part && s.path === path)) reject();
			const match = matches[0];
			if (match) {
				checkSibling(plan, match, { part, path }, resolve);
			} else {
				if (!/^[A-Z]\w*$/.test(name)) reject();
				external.set(name, resolve(name));
			}
		}
		if (external.size) readMounts(plan, path, external, read);
	};
}

function verifyIntegration(raw: unknown, scope: z.infer<typeof scopeSchema>, path: string) {
	const link = integration.safeParse(raw);
	if (
		!link.success ||
		link.data.routePath !== scope.routePath ||
		link.data.entryPath !== scope.entryPath ||
		link.data.viewPath !== path ||
		link.data.mount !== scope.mount
	)
		reject();
	if (
		!scope.entryPath.startsWith(scope.appRoot + '/') ||
		!scope.routePath.startsWith(scope.appRoot + '/routes/') ||
		!/^(?:packages\/[\w-]+\/)?src\/routes\/(?:[\w-]+\/)*\+page\.svelte$/.test(scope.routePath)
	)
		reject();
}

function checkSibling(
	plan: z.infer<typeof uiPlan>,
	match: z.infer<typeof uiPlan>['sections'][number],
	{ part, path }: { part: string; path: string },
	resolve: (name: string, declared?: string) => string
) {
	const scope = targetScope(plan, path);
	if (
		match.id === part ||
		!match.componentName ||
		!match.path ||
		match.path === path ||
		!scope.targetPaths.includes(match.path) ||
		!match.path.startsWith(scope.appRoot + '/')
	)
		reject();
	resolve(match.componentName, match.path);
}

// The reviewed dialog dispatches selected === 'projects' to HubHomeProjects.
// Its chosen project.id drives readProject. Re-review the entry and both sources if that selection flow changes.
function navigation(
	plan: z.infer<typeof uiPlan>,
	ref: { name: string; part: string; path: string; count: number },
	files: ReadonlyMap<string, string>,
	read: (file: string) => string
) {
	if (ref.name !== 'Projects' || plan.name !== 'ProjectDetail') return false;
	if (ref.count || plan.item !== 'djpf3t' || ref.part !== 'project-identity-actions') reject();
	for (const file of files.keys()) if (file.endsWith('/Projects.svelte')) reject();
	if (!plan.sections.some((s) => s.id === ref.part && s.path === ref.path)) reject();
	verifyProjects(plan, ref.path, read);
	return true;
}

function verifyProjects(
	plan: z.infer<typeof uiPlan>,
	path: string,
	read: (file: string) => string
) {
	const scope = targetScope(plan, path);
	const actions = z.object({ actions: names }).safeParse(plan.applicationScope);
	if (
		scope.appRoot !== 'packages/hub/src' ||
		path !== scope.appRoot + '/built/pages/HubProjectDetailPage.svelte' ||
		scope.entryPath !== scope.appRoot + '/components/projects-sessions/HubHome.svelte' ||
		scope.routePath !== scope.appRoot + '/routes/+page.svelte' ||
		!actions.success ||
		!actions.data.actions.includes('Back to Projects') ||
		!/\bProjects\b/.test(scope.mount)
	)
		reject();
	const home = 'packages/reports/src/components/projects-sessions/hub-home/';
	const dialogs = home + 'HubHomeDialogs.svelte';
	const projects = home + 'HubHomeProjects.svelte';
	verifyIntegration(plan.integration, scope, path);
	verifyUiMounts(
		scope,
		new Map([
			['HubHome', scope.entryPath],
			['HubHomeDialogs', dialogs],
			['HubHomeProjects', projects]
		]),
		read
	);
	const digest = createHash('sha256')
		.update(JSON.stringify([read(scope.entryPath), read(dialogs), read(projects)]))
		.digest('hex');
	if (digest !== '97c78ebb5e0eeb730fa3e8500ec1baf9cfa53b150f4828c4aef478e54e43af03') reject();
}
