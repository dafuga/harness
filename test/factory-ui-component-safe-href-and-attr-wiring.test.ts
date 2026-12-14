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

describe('standalone component safe dynamic href guard and attribute-bound field wiring', () => {
	it('allows guarded ActionButton href={href} and attribute-bound variant/href/ariaLabel with 0 findings', () => {
		const clean = `<script lang="ts">
			import type { ActionButtonProps } from './ActionButton.types';
			let { label = '', variant = 'primary', href = '', ariaLabel = '', onClick = () => {} }: ActionButtonProps = $props();
		</script>
		<span data-part="ActionButton">
			{#if typeof href === 'string' && (href.startsWith('https://') || (href.startsWith('/') && !href.startsWith('//')))}
				<a class="ab-btn" data-variant={variant} href={href} aria-label={ariaLabel} target="_blank" rel="noopener noreferrer" data-field="label">{label}</a>
			{:else}
				<button type="button" class="ab-btn" data-variant={variant} aria-label={ariaLabel} data-action="onClick" onclick={onClick} data-field="label">{label}</button>
			{/if}
		</span>`;
		const issues = verifyUi(actionButtonPlan('component'), JSON.stringify({ files: [{ path: BTN_PATH, content: clean }] }));
		expect(issues).toEqual([]);
	});

	it('fails rejected/1-style unguarded href={href} (naming allowed form) and forbids hidden helper spans', () => {
		const rejected1 = `<script lang="ts">
			import type { ActionButtonProps } from './ActionButton.types';
			let { label = '', variant = 'primary', href = '', ariaLabel = '', onClick = () => {} }: ActionButtonProps = $props();
		</script>
		<span data-part="ActionButton">
			<span hidden data-field="variant">{variant}</span>
			{#if href}
				<a class="ab-btn" href={href} aria-label={ariaLabel} data-field="label">{label}</a>
			{:else}
				<button type="button" class="ab-btn" data-action="onClick" onclick={onClick} data-field="label">{label}</button>
			{/if}
		</span>`;
		const issues = verifyUi(actionButtonPlan('component'), JSON.stringify({ files: [{ path: BTN_PATH, content: rejected1 }] }));
		expect(issues.some((i) => /Unsafe plain route on a:.*href=\{href\}.*startsWith\('https:\/\/'\)/i.test(i))).toBe(true);
		expect(issues.some((i) => /Hidden helper element <span hidden data-field="variant"> is forbidden/i.test(i))).toBe(true);
	});

	it('refuses unsafe counter-examples (javascript:, http:, unguarded //, missing rel on target=_blank, and page-kind dynamic href)', () => {
		const make = (guard: string, rel = 'rel="noopener noreferrer"') => `<script lang="ts">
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

		const jsIssues = verifyUi(actionButtonPlan('component'), JSON.stringify({ files: [{ path: BTN_PATH, content: make("href.startsWith('javascript:')") }] }));
		expect(jsIssues.some((i) => /Unsafe plain route on a:/i.test(i))).toBe(true);

		const httpIssues = verifyUi(actionButtonPlan('component'), JSON.stringify({ files: [{ path: BTN_PATH, content: make("href.startsWith('http://')") }] }));
		expect(httpIssues.some((i) => /Unsafe plain route on a:/i.test(i))).toBe(true);

		const doubleSlashIssues = verifyUi(actionButtonPlan('component'), JSON.stringify({ files: [{ path: BTN_PATH, content: make("href.startsWith('/')") }] }));
		expect(doubleSlashIssues.some((i) => /Unsafe plain route on a:/i.test(i))).toBe(true);

		const missingRelIssues = verifyUi(
			actionButtonPlan('component'),
			JSON.stringify({ files: [{ path: BTN_PATH, content: make("href.startsWith('https://')", '') }] })
		);
		expect(missingRelIssues.some((i) => /target="_blank" requires rel="noopener noreferrer"/i.test(i))).toBe(true);

		// A page target must NOT bypass planned route checks via the component-only href guard.
		const pageIssues = verifyUi(
			actionButtonPlan('page'),
			JSON.stringify({ files: [{ path: BTN_PATH, content: make("href.startsWith('https://')") }] })
		);
		expect(pageIssues.some((i) => /Unsafe plain route on a:/i.test(i))).toBe(true);
	});

	it('names the exact allowed dynamic href guard form in the first prompt for component plans declaring href', () => {
		const text = plainRouteInstruction(actionButtonPlan('component'));
		expect(text).toContain("href.startsWith('https://')");
		expect(text).toContain("!href.startsWith('//')");
		expect(text).toContain('rel="noopener noreferrer"');
	});
});
