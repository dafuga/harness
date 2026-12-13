// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { literal, walk } from './uiWiringAst';
import { sourceBindings } from './uiWiringControls';
import { draftBindings } from './uiWiringDraft';
import type { wiring } from './uiWiringPlan';

export { walk };

const wave = z.strictObject({
	files: z
		.array(z.strictObject({ path: z.string(), content: z.string().max(1048576) }))
		.min(1)
		.max(100)
});
function isShellPath(path: string) {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/, '').endsWith('Shell');
}
type VerifyContext = {
	plan: z.infer<typeof wiring>;
	approved: unknown;
	issues: string[];
};
function fileRoutes(bindings: z.infer<typeof wiring>['bindings']) {
	const routes = new Map<string, string[]>();
	for (const b of bindings) {
		if (b.kind !== 'route') continue;
		const href = b.route ?? b.step;
		routes.set(href, [...(routes.get(href) ?? []), 'route ' + b.prop]);
	}
	return routes;
}
function checkFile(ctx: VerifyContext, path: string, content: string) {
	const bindings = ctx.plan.bindings.filter((b) => b.component === path);
	const expected = new Set(bindings.map((b) => b.kind + ' ' + b.prop));
	try {
		const findings = ctx.approved
			? draftBindings(content, path, ctx.plan, { approved: ctx.approved, walk, literal })
			: sourceBindings(content, expected, fileRoutes(bindings), isShellPath(path));
		for (const issue of findings) ctx.issues.push(path + ' — ' + issue);
	} catch {
		ctx.issues.push(
			path +
				(ctx.approved
					? ' — Invalid Svelte syntax or unsupported $props pattern. Use typed object destructuring.'
					: ' — hand-written glue or unsupported component source')
		);
	}
}
export function verifyUi(plan: z.infer<typeof wiring>, code: unknown, approved?: unknown) {
	const issues = [...plan.issues];
	const paths = new Set(plan.bindings.map((b) => b.component));
	const seen = new Set<string>();
	let files: z.infer<typeof wave>['files'];
	try {
		files = wave.parse(JSON.parse(z.string().parse(code))).files;
	} catch {
		return [...issues, 'Invalid UI file bundle. Expected JSON with Svelte files.'];
	}
	const ctx: VerifyContext = { plan, approved, issues };
	for (const { path, content } of files) {
		if (seen.has(path)) issues.push('Duplicate component ' + path);
		seen.add(path);
		paths.delete(path);
		checkFile(ctx, path, content);
	}
	for (const path of paths) issues.push('Missing component ' + path);
	return [...new Set(issues)].slice(0, 100);
}
