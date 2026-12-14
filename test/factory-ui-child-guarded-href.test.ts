import { describe, expect, it } from 'vitest';
import { childSourceSafelyGuardsHrefProp } from '../src/commands/development-tooling/factory-command/uiWiringSafeComponentHref';
import { plainRouteInstruction } from '../src/commands/development-tooling/factory-command/uiWiringRunBuildSections';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

const NOTICE_PATH = 'packages/reports/src/built/components/InlineNotice.svelte';
const PAGE_PATH = 'packages/reports/src/built/pages/HubInlineNoticePage.svelte';
const CHILD_PATH = 'packages/reports/src/built/components/ActionButton.svelte';

const GUARDED_ACTION_BUTTON = `<script lang="ts">
	let { label, href }: { label: string; href?: string } = $props();
</script>
{#if typeof href === 'string' && (href.startsWith('https://') || (href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/\\\\')))}
	<a href={href} target="_blank" rel="noopener noreferrer">{label}</a>
{:else}
	<button type="button">{label}</button>
{/if}`;

const UNGUARDED_ACTION_BUTTON = `<script lang="ts">
	let { label, href }: { label: string; href?: string } = $props();
</script>
{#if href}
	<a href={href}>{label}</a>
{/if}`;

const PARTIALLY_UNGUARDED_ACTION_BUTTON = `<script lang="ts">
	let { label, href }: { label: string; href?: string } = $props();
</script>
{#if typeof href === 'string' && href.startsWith('https://')}
	<a href={href} target="_blank" rel="noopener noreferrer">{label}</a>
{:else}
	<a href={href}>{label}</a>
{/if}`;

function makePlan(kind: 'component' | 'page'): UiWiringPlan {
	const ownerPath = kind === 'component' ? NOTICE_PATH : PAGE_PATH;
	return {
		target: kind === 'component' ? 'InlineNotice' : 'HubInlineNoticePage',
		kind,
		components: [
			{ name: kind === 'component' ? 'InlineNotice' : 'HubInlineNoticePage', component: ownerPath, status: 'create' },
			{ name: 'ActionButton', component: CHILD_PATH, status: 'reuse' }
		],
		bindings: [
			{
				component: ownerPath,
				kind: 'field',
				prop: 'message',
				label: 'Notice message',
				step: 'inline-notice',
				selector: 'p.notice-msg'
			},
			{
				component: ownerPath,
				kind: 'field',
				prop: 'href',
				label: 'Action link',
				step: 'inline-notice',
				selector: '.notice-action'
			}
		],
		issues: []
	} as unknown as UiWiringPlan;
}

function noticeSource(hrefAttr: string, childImport = './ActionButton.svelte'): string {
	return `<script lang="ts">
	import ActionButton from '${childImport}';
	let { message, href }: { message: string; href?: string } = $props();
</script>
<div class="inline-notice">
	<p class="notice-msg" data-field="message">{message}</p>
	{#if href}
		<ActionButton label="Open" ${hrefAttr} />
	{/if}
</div>`;
}

describe('childSourceSafelyGuardsHrefProp and locked-child dynamic href forwarding', () => {
	it('verifies guarded vs unguarded child sources directly', () => {
		expect(childSourceSafelyGuardsHrefProp(GUARDED_ACTION_BUTTON, 'href')).toBe(true);
		expect(childSourceSafelyGuardsHrefProp(UNGUARDED_ACTION_BUTTON, 'href')).toBe(false);
		expect(childSourceSafelyGuardsHrefProp(PARTIALLY_UNGUARDED_ACTION_BUTTON, 'href')).toBe(false);
	});

	it('allows component InlineNotice to pass planned href={href} unchanged to a locked child with safe guard', () => {
		const plan = makePlan('component');
		const bundle = JSON.stringify({
			files: [{ path: NOTICE_PATH, content: noticeSource('href={href}') }]
		});
		const issues = verifyUi(
			plan,
			bundle,
			undefined,
			new Map([[CHILD_PATH, new Set(['label', 'href'])]]),
			new Set([CHILD_PATH]),
			new Map([[CHILD_PATH, GUARDED_ACTION_BUTTON]])
		);
		expect(issues.filter((i) => /href/i.test(i))).toEqual([]);
	});

	it('refuses component passing href={href} to a locked child WITHOUT the safe guard', () => {
		const plan = makePlan('component');
		const bundle = JSON.stringify({
			files: [{ path: NOTICE_PATH, content: noticeSource('href={href}') }]
		});
		const issues = verifyUi(
			plan,
			bundle,
			undefined,
			new Map([[CHILD_PATH, new Set(['label', 'href'])]]),
			new Set([CHILD_PATH]),
			new Map([[CHILD_PATH, UNGUARDED_ACTION_BUTTON]])
		);
		expect(issues.some((i) => i.includes('Unsafe dynamic href prop passed to ActionButton'))).toBe(true);
		expect(issues.some((i) => i.includes('href={href}') && i.includes('locked child'))).toBe(true);
	});

	it('refuses component passing a modified/concatenated href to a guarded locked child', () => {
		const plan = makePlan('component');
		const bundle = JSON.stringify({
			files: [{ path: NOTICE_PATH, content: noticeSource('href={"/prefix/" + href}') }]
		});
		const issues = verifyUi(
			plan,
			bundle,
			undefined,
			new Map([[CHILD_PATH, new Set(['label', 'href'])]]),
			new Set([CHILD_PATH]),
			new Map([[CHILD_PATH, GUARDED_ACTION_BUTTON]])
		);
		expect(issues.some((i) => i.includes('Unsafe dynamic href prop passed to ActionButton'))).toBe(true);
	});

	it('refuses a PAGE passing dynamic href={href} even to a guarded locked child', () => {
		const plan = makePlan('page');
		const bundle = JSON.stringify({
			files: [{ path: PAGE_PATH, content: noticeSource('href={href}', '../components/ActionButton.svelte') }]
		});
		const issues = verifyUi(
			plan,
			bundle,
			undefined,
			new Map([[CHILD_PATH, new Set(['label', 'href'])]]),
			new Set([CHILD_PATH]),
			new Map([[CHILD_PATH, GUARDED_ACTION_BUTTON]])
		);
		expect(issues.some((i) => i.includes('Unsafe dynamic href prop passed to ActionButton'))).toBe(true);
		expect(issues.some((i) => i.includes('Undeclared component ActionButton'))).toBe(false);
	});

	it('names the locked-child forwarding form in plainRouteInstruction for component plans', () => {
		const instruction = plainRouteInstruction(makePlan('component'));
		expect(instruction).toContain('href={href}');
		expect(instruction).toContain('locked child component');
	});
});
