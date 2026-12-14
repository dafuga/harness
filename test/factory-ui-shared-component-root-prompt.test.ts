import { parse } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { checkComponentStaticCss } from '../src/commands/development-tooling/factory-command/uiComponentCssChecks';
import {
	SHARED_COMPONENT_ROOT_CSS_RULES,
	sharedComponentRootCssPromptSection
} from '../src/commands/development-tooling/factory-command/uiComponentRootCssRules';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRunPrompts';

function makeComponentPlan(target: string, kind: 'component' | 'page' = 'component') {
	const path =
		kind === 'component'
			? `packages/reports/src/built/components/${target}.svelte`
			: `packages/reports/src/built/pages/${target}.svelte`;
	return {
		version: 1,
		target,
		kind,
		model: 'muse-ember-1.1:medium',
		inventory: [],
		bindings: [
			{
				kind: 'field',
				selector: 'div.root',
				label: 'Label',
				component: path,
				prop: 'label',
				factory: 'ui-local',
				step: 'label',
				port: 'label',
				apiRequest: 'local only',
				module: 'output/built-factories/ui-local/steps/label/label.ts',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [],
		issues: []
	} as unknown as Parameters<typeof buildInstructions>[0];
}

describe('shared component root CSS rules: single source of truth between verifyUi and first prompt', () => {
	it('includes every SHARED_COMPONENT_ROOT_CSS_RULES finding and CSS line near the top of buildInstructions for components', () => {
		const plan = makeComponentPlan('InlineNotice', 'component');
		const prompt = buildInstructions(plan, false);

		const sectionIdx = prompt.indexOf('Shared component root CSS');
		expect(sectionIdx).toBeGreaterThanOrEqual(0);
		expect(sectionIdx).toBeLessThan(200);
		expect(prompt).toContain('width: 100%; box-sizing: border-box;');

		for (const rule of SHARED_COMPONENT_ROOT_CSS_RULES) {
			expect(prompt, `missing prompt for ${rule.id}`).toContain(rule.prompt);
			expect(prompt, `missing finding text for ${rule.id}`).toContain(rule.finding);
		}
	});

	it('guarantees every checkComponentStaticCss finding has its matching rule in the first prompt', () => {
		const plan = makeComponentPlan('ActionButton', 'component');
		const prompt = buildInstructions(plan, false);
		const badSource = `<div class="ab-root">Click</div>`;
		const badCss = `.ab-root { height: 100vh; margin: 0 auto; max-width: 720px; --hx-color-primary: #000; }`;
		const doc = parse(badSource, { modern: true });
		const issues: string[] = [];

		checkComponentStaticCss(
			badCss,
			doc,
			{ isComponentKind: true, isSharedComponent: true, isShell: false },
			issues
		);

		expect(issues.length).toBe(SHARED_COMPONENT_ROOT_CSS_RULES.length);
		for (const issue of issues) {
			const matchedRule = SHARED_COMPONENT_ROOT_CSS_RULES.find((r) => issue.includes(r.finding));
			expect(matchedRule, `unmapped finding: ${issue}`).toBeDefined();
			expect(prompt).toContain(matchedRule!.finding);
			expect(prompt).toContain(matchedRule!.prompt);
		}
	});

	it('omits the shared component root CSS section for shells and pages', () => {
		expect(sharedComponentRootCssPromptSection({ kind: 'component', target: 'HubPagesShell' })).toBe('');
		expect(sharedComponentRootCssPromptSection({ kind: 'page', target: 'HubScheduledPage' })).toBe('');
	});
});
