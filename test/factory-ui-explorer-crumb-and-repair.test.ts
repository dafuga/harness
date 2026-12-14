import { compile } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { checkExplorerSource } from '../src/commands/development-tooling/factory-command/uiWiringExplorerChecks';
import { classifyVisualRepairFailure } from '../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop';
import { eyeReviewGuidance } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import { instruction } from '../src/commands/development-tooling/factory-command/uiWiringRunPrompts';

describe('Explorer crumb projectId rule, eye-review visual repair classification, and shell inset guidance', () => {
	it('refuses projectId in crumb visible text while allowing projectId in href with projectName || "Project"', () => {
		const badSource = `<script lang="ts">
			let { overview }: { overview: { projectId: string; projectName?: string } } = $props();
		</script>
		<main data-part="ProjectParts">
			<nav class="ex-crumb">
				<a href="/projects">Projects</a>
				<a href={\`/projects/\${overview.projectId}\`}>{overview.projectName || overview.projectId || 'Project'}</a>
				<a href={\`/projects/\${overview.projectId}/parts\`} aria-current="page">Parts</a>
			</nav>
			<section id="pages"><p>No pages yet</p></section>
			<section id="components"><p>No components yet</p></section>
			<section id="factories"><p>No factories yet</p></section>
		</main>`;
		const badAst = compile(badSource, { filename: 'ProjectParts.svelte', modernAst: true }).ast;
		const badIssues: string[] = [];
		checkExplorerSource({ target: 'ProjectParts', fragment: badAst.fragment, dynamicRoutes: new Map(), issues: badIssues });
		expect(badIssues.some((i) => /references or falls back to projectId/i.test(i))).toBe(true);

		const goodSource = badSource.replace(
			"{overview.projectName || overview.projectId || 'Project'}",
			"{overview?.projectName || 'Project'}"
		);
		const goodAst = compile(goodSource, { filename: 'ProjectParts.svelte', modernAst: true }).ast;
		const goodIssues: string[] = [];
		checkExplorerSource({ target: 'ProjectParts', fragment: goodAst.fragment, dynamicRoutes: new Map(), issues: goodIssues });
		expect(goodIssues).toEqual([]);
	});

	it('classifies "Eye review did not pass" as visual-repair so repair rounds actually recode', () => {
		const res = classifyVisualRepairFailure(
			"Eye review did not pass: Renders overview.projectId when overview.projectName is empty instead of 'Project'"
		);
		expect(res.kind).toBe('visual-repair');
	});

	it('tells the eye judge that the app shell owns outer page inset/padding', () => {
		const guide = eyeReviewGuidance('test-part-and-eye-review', {});
		expect(guide).toMatch(/shell owns the page outer padding\/inset/i);
		expect(guide).toMatch(/NEVER fail a page for having 0 outer padding/i);
	});

	it('unifies Explorer prompt rules to fallback "Project" and never projectId', () => {
		for (const target of [
			'ProjectParts',
			'ProjectPages',
			'ProjectComponents',
			'ProjectFactories',
			'ProjectPageDetail',
			'ProjectComponentDetail',
			'ProjectFactoryDetail'
		]) {
			const rules = instruction(process.cwd(), { name: target }, []);
			expect(rules).toMatch(/NEVER projectId as visible text/i);
			expect(rules).not.toMatch(/\|\|\s*projectId\b/);
		}
	});
});
