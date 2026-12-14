import { describe, expect, it } from 'vitest';
import { plainRouteInstruction } from '../src/commands/development-tooling/factory-command/uiWiringRunBuildSections';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

const BTN_PATH = 'packages/reports/src/built/components/ActionButton.svelte';

function actionButtonPlan(kind: 'component' | 'page' = 'component'): UiWiringPlan {
	return {
		target: 'ActionButton',
		kind,
		inventory: [],
		components: [],
		states: [],
		issues: [],
		bindings: [
			{ component: BTN_PATH, kind: 'field', prop: 'label', label: 'Button label', selector: 'button, a', factory: 'ui-local', step: 'ui-local', port: 'label' },
			{ component: BTN_PATH, kind: 'field', prop: 'variant', label: 'Variant', selector: 'button, a', factory: 'ui-local', step: 'ui-local', port: 'variant' },
			{ component: BTN_PATH, kind: 'field', prop: 'href', label: 'Optional href', selector: 'a', factory: 'ui-local', step: 'ui-local', port: 'href' },
			{ component: BTN_PATH, kind: 'field', prop: 'ariaLabel', label: 'Accessible label', selector: 'button, a', factory: 'ui-local', step: 'ui-local', port: 'ariaLabel' },
			{ component: BTN_PATH, kind: 'action', prop: 'onClick', label: 'Click', selector: 'button', factory: 'ui-local', step: 'ui-local', port: 'onClick' }
		]
	} as unknown as UiWiringPlan;
}

const makeButton = (guard: string, rel = 'rel="noopener noreferrer"') => `<script lang="ts">
	import type { ActionButtonProps } from './ActionButton.types';
	let { label = '', variant = 'primary', href = '', ariaLabel = '', onClick = () => {} }: ActionButtonProps = $props();
</script>
<span data-part="ActionButton">
	{#if ${guard}}
		<a class="ab-btn" data-variant={variant} href={href} aria-label={ariaLabel} target="_blank" ${rel} data-field="label">{label}</a>
	{:else}
		<button type="button" class="ab-btn" data-variant={variant} aria-label={ariaLabel} data-action="onClick" onclick={onClick} data-field="label">{label}</button>
	{/if}
</span>`;

describe('standalone component safe dynamic href implication check and non-content attribute wiring', () => {
	it('allows full implication-safe ActionButton href guard (https:// or / without // and /\\) and non-content attr wiring', () => {
		const validGuard = "typeof href === 'string' && (href.startsWith('https://') || (href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/\\\\')))";
		const issues = verifyUi(actionButtonPlan('component'), JSON.stringify({ files: [{ path: BTN_PATH, content: makeButton(validGuard) }] }));
		expect(issues).toEqual([]);
	});

	it('refuses every boolean-logic bypass counter-example and {:else} anchor', () => {
		const unsafeGuards = [
			"href.startsWith('https://') || true",
			"href.startsWith('https://') || variant === 'link'",
			"href.startsWith('/') || !href.startsWith('//')",
			"!(!href.startsWith('https://'))",
			"href.startsWith('/') && !href.startsWith('//')",
			"href.startsWith('javascript:')",
			"href.startsWith('http://')",
			"href"
		];
		for (const guard of unsafeGuards) {
			const issues = verifyUi(actionButtonPlan('component'), JSON.stringify({ files: [{ path: BTN_PATH, content: makeButton(guard) }] }));
			expect(issues.some((i) => /Unsafe plain route on a:/i.test(i)), `Expected guard to fail: ${guard}`).toBe(true);
		}

		// Anchor inside {:else} of a valid guard MUST fail.
		const elseAnchor = `<script lang="ts">
			import type { ActionButtonProps } from './ActionButton.types';
			let { label = '', variant = 'primary', href = '', ariaLabel = '', onClick = () => {} }: ActionButtonProps = $props();
		</script>
		<span data-part="ActionButton">
			{#if href.startsWith('https://')}
				<button type="button" data-variant={variant} aria-label={ariaLabel} data-action="onClick" onclick={onClick} data-field="label">{label}</button>
			{:else}
				<a href={href} data-field="label">{label}</a>
			{/if}
		</span>`;
		const elseIssues = verifyUi(actionButtonPlan('component'), JSON.stringify({ files: [{ path: BTN_PATH, content: elseAnchor }] }));
		expect(elseIssues.some((i) => /Unsafe plain route on a:/i.test(i))).toBe(true);

		// Missing rel on target="_blank" fails.
		const missingRel = verifyUi(
			actionButtonPlan('component'),
			JSON.stringify({ files: [{ path: BTN_PATH, content: makeButton("href.startsWith('https://')", '') }] })
		);
		expect(missingRel.some((i) => /target="_blank" requires rel="noopener noreferrer"/i.test(i))).toBe(true);

		// Page target cannot use component-only dynamic href guard.
		const pageIssues = verifyUi(
			actionButtonPlan('page'),
			JSON.stringify({ files: [{ path: BTN_PATH, content: makeButton("href.startsWith('https://')") }] })
		);
		expect(pageIssues.some((i) => /Unsafe plain route on a:/i.test(i))).toBe(true);
	});

	it('forbids hidden helper spans and requires visible text for content props (label, question, title) on components and pages', () => {
		const hiddenSpan = `<script lang="ts">
			import type { ActionButtonProps } from './ActionButton.types';
			let { label = '', variant = 'primary', href = '', ariaLabel = '', onClick = () => {} }: ActionButtonProps = $props();
		</script>
		<span data-part="ActionButton">
			<span hidden data-field="variant">{variant}</span>
			<button type="button" data-action="onClick" onclick={onClick} data-field="label">{label}</button>
		</span>`;
		const hiddenIssues = verifyUi(actionButtonPlan('component'), JSON.stringify({ files: [{ path: BTN_PATH, content: hiddenSpan }] }));
		expect(hiddenIssues.some((i) => /Hidden helper element <span hidden data-field="variant"> is forbidden/i.test(i))).toBe(true);

		// Content prop `label` bound ONLY to title={label} / data-x={label} (never visible text) MUST fail!
		const attrOnlyContent = `<script lang="ts">
			import type { ActionButtonProps } from './ActionButton.types';
			let { label = '', variant = 'primary', href = '', ariaLabel = '', onClick = () => {} }: ActionButtonProps = $props();
		</script>
		<span data-part="ActionButton">
			<button type="button" data-variant={variant} data-x={label} title={label} aria-label={ariaLabel} data-action="onClick" onclick={onClick}>Click</button>
		</span>`;
		const contentIssues = verifyUi(actionButtonPlan('component'), JSON.stringify({ files: [{ path: BTN_PATH, content: attrOnlyContent }] }));
		expect(contentIssues.some((i) => /Missing field label/i.test(i))).toBe(true);

		// On a page, even `variant` in an attribute does NOT satisfy Missing field.
		const pageAttrOnly = verifyUi(actionButtonPlan('page'), JSON.stringify({ files: [{ path: BTN_PATH, content: attrOnlyContent }] }));
		expect(pageAttrOnly.some((i) => /Missing field variant/i.test(i))).toBe(true);
	});

	it('names the exact allowed dynamic href guard form including "/\\\\" in the first prompt', () => {
		const text = plainRouteInstruction(actionButtonPlan('component'));
		expect(text).toContain("href.startsWith('https://')");
		expect(text).toContain("!href.startsWith('//')");
		expect(text).toContain("!href.startsWith('/\\\\')");
		expect(text).toContain('rel="noopener noreferrer"');
	});
});
