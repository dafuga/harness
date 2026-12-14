import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createUiTypeResolver, uiProps } from '../src/commands/development-tooling/factory-command/factoryUiProps';
import {
	childSourceSafelyGuardsHrefProp
} from '../src/commands/development-tooling/factory-command/uiWiringSafeComponentHref';
import { plainRouteInstruction } from '../src/commands/development-tooling/factory-command/uiWiringRunBuildSections';
import { runPinPreflight } from '../src/commands/development-tooling/factory-command/uiWiringPinPreflight';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

const NOTICE_PATH = 'packages/reports/src/built/components/InlineNotice.svelte';
const PAGE_PATH = 'packages/reports/src/built/pages/HubInlineNoticePage.svelte';
const CHILD_PATH = 'packages/reports/src/built/components/ActionButton.svelte';
const CHILD_TYPES_PATH = 'packages/reports/src/built/components/ActionButton.types.ts';

const GUARDED_ACTION_BUTTON_TYPES = `export interface ActionButtonProps {
	label: string;
	variant?: 'primary' | 'secondary' | 'destructive' | 'link';
	busyLabel?: string | null;
	disabledReason?: string | null;
	href?: string | null;
	onClick?: () => void;
}`;

const GUARDED_ACTION_BUTTON = `<script lang="ts">
	import type { ActionButtonProps } from './ActionButton.types';
	let { label, variant = 'primary', busyLabel = null, disabledReason = null, href = null, onClick }: ActionButtonProps = $props();
</script>
{#if typeof href === 'string' && (href.startsWith('https://') || (href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/\\\\')))}
	<a class="ab-btn ab-btn--link" data-variant={variant} href={href} target="_blank" rel="noopener noreferrer">{label}</a>
{:else}
	<button class="ab-btn" type="button" data-variant={variant} data-busy={busyLabel ? 'true' : undefined} data-action="onClick" onclick={onClick}>{busyLabel ?? label}</button>
{/if}
{#if disabledReason}
	<p class="ab-reason" data-field="disabledReason">{disabledReason}</p>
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

const tempDirs: string[] = [];
afterEach(() => {
	delete process.env.HARNESS_ACCEPTED_LIST_PATH;
	delete process.env.HARNESS_ACCEPTED_BUILDS_DIR;
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function makePlan(kind: 'component' | 'page'): UiWiringPlan {
	const ownerPath = kind === 'component' ? NOTICE_PATH : PAGE_PATH;
	return {
		target: 'InlineNotice',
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

/** Real InlineNotice pin shape from output/ember/opus/pins/InlineNotice.input.json. */
function makeRealInlineNoticePlan(kind: 'component' | 'page' = 'component'): UiWiringPlan {
	const ownerPath = kind === 'component' ? NOTICE_PATH : PAGE_PATH;
	return {
		version: 1,
		target: 'InlineNotice',
		kind,
		model: 'muse-ember-1.1:medium',
		inventory: [],
		components: [
			{ name: kind === 'component' ? 'InlineNotice' : 'HubInlineNoticePage', component: ownerPath, status: 'create' },
			{ name: 'ActionButton', component: CHILD_PATH, status: 'reuse' }
		],
		bindings: [
			{ kind: 'field', selector: 'div.in-notice', label: 'Notice message text', component: ownerPath, prop: 'message', factory: 'ui-local', step: 'notice-msg', port: 'message' },
			{ kind: 'field', selector: 'div.in-notice[data-tone]', label: 'Tone', component: ownerPath, prop: 'tone', factory: 'ui-local', step: 'notice-tone', port: 'tone' },
			{ kind: 'field', selector: 'div.in-notice[aria-busy]', label: 'Busy flag', component: ownerPath, prop: 'busy', factory: 'ui-local', step: 'notice-busy', port: 'busy' },
			{ kind: 'field', selector: 'div.in-actions', label: 'Actions list', component: ownerPath, prop: 'actions', factory: 'ui-local', step: 'notice-actions', port: 'actions' },
			{ kind: 'action', selector: 'button.in-act', label: 'Invoke notice action', component: ownerPath, prop: 'onAction', factory: 'ui-local', step: 'notice-action', port: 'onAction' },
			{ kind: 'field', selector: 'button.ab-btn', label: 'Button label', component: CHILD_PATH, prop: 'label', factory: 'ui-local', step: 'btn-label', port: 'label' },
			{ kind: 'field', selector: 'button.ab-btn[data-variant]', label: 'Button variant', component: CHILD_PATH, prop: 'variant', factory: 'ui-local', step: 'btn-variant', port: 'variant' },
			{ kind: 'field', selector: 'button.ab-btn[data-busy]', label: 'Busy label', component: CHILD_PATH, prop: 'busyLabel', factory: 'ui-local', step: 'btn-busy', port: 'busyLabel' },
			{ kind: 'field', selector: 'p.ab-reason', label: 'Disabled reason', component: CHILD_PATH, prop: 'disabledReason', factory: 'ui-local', step: 'btn-reason', port: 'disabledReason' },
			{ kind: 'field', selector: 'a.ab-btn--link', label: 'Optional href', component: CHILD_PATH, prop: 'href', factory: 'ui-local', step: 'btn-href', port: 'href' },
			{ kind: 'action', selector: 'button.ab-btn', label: 'Click action', component: CHILD_PATH, prop: 'onClick', factory: 'ui-local', step: 'btn-click', port: 'onClick' }
		],
		states: [
			{
				name: 'populated',
				shows: 'Notice message with action buttons',
				fixtureProps: {
					[ownerPath]: {
						message: 'Could not reach your linked Mac.',
						tone: 'warning',
						busy: false,
						actions: [{ id: 'retry', label: 'Retry', variant: 'primary', href: 'https://example.com/help' }]
					}
				}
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

	it('resolves ActionButtonProps from in-memory bundle/locked .types.ts via createUiTypeResolver', () => {
		const resolver = createUiTypeResolver({
			files: new Map([[CHILD_TYPES_PATH, GUARDED_ACTION_BUTTON_TYPES]])
		});
		const props = uiProps(GUARDED_ACTION_BUTTON, false, resolver, CHILD_PATH);
		expect(props.map((p) => p.name)).toEqual([
			'label',
			'variant',
			'busyLabel',
			'disabledReason',
			'href',
			'onClick'
		]);
	});

	it('allows literal null, undefined, and empty string href on both component and page', () => {
		for (const kind of ['component', 'page'] as const) {
			const plan = makePlan(kind);
			const ownerPath = kind === 'component' ? NOTICE_PATH : PAGE_PATH;
			const childImport = kind === 'component' ? './ActionButton.svelte' : '../components/ActionButton.svelte';
			for (const attr of ['href={null}', 'href={undefined}', 'href=""', 'href={""}']) {
				const bundle = JSON.stringify({
					files: [{ path: ownerPath, content: noticeSource(attr, childImport) }]
				});
				const issues = verifyUi(
					plan,
					bundle,
					undefined,
					new Map([[CHILD_PATH, new Set(['label', 'href'])]]),
					new Set([CHILD_PATH])
				);
				expect(issues.filter((i) => /Unsafe dynamic href/i.test(i))).toEqual([]);
			}
		}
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

	it('allows realistic InlineNotice #each (keyed + .slice(0, 2)) and indexed actions[0]?.href to locked ActionButton with 0 findings', () => {
		const plan = makeRealInlineNoticePlan('component');
		const realisticInlineNotice = `<script lang="ts">
	import ActionButton from './ActionButton.svelte';
	interface NoticeAction { id: string; label: string; variant?: 'primary' | 'secondary' | 'destructive' | 'link'; href?: string | null }
	let { message, tone = 'info', busy = false, actions = [], onAction }: {
		message: string;
		tone?: 'error' | 'warning' | 'info' | 'success';
		busy?: boolean;
		actions?: NoticeAction[];
		onAction?: (id: string) => void;
	} = $props();
</script>
<div class="in-notice" data-tone={tone} aria-busy={busy ? 'true' : undefined}>
	<p class="in-msg" data-field="message">{message}</p>
	{#if actions.length > 0}
		<div class="in-actions" data-field="actions">
			{#each actions.slice(0, 2) as action (action.id)}
				<ActionButton
					label={action.label}
					variant={action.variant ?? 'secondary'}
					href={action.href}
					onClick={onAction}
				/>
			{/each}
		</div>
	{/if}
</div>`;
		const bundle = JSON.stringify({
			files: [{ path: NOTICE_PATH, content: realisticInlineNotice }]
		});
		const issues = verifyUi(
			plan,
			bundle,
			undefined,
			new Map([[CHILD_PATH, new Set(['label', 'variant', 'busyLabel', 'disabledReason', 'href', 'onClick'])]]),
			new Set([CHILD_PATH]),
			new Map([[CHILD_PATH, GUARDED_ACTION_BUTTON]])
		);
		expect(issues).toEqual([]);

		// Indexed access actions[0]?.href also passes.
		const indexedNotice = realisticInlineNotice.replace(
			'{#each actions.slice(0, 2) as action (action.id)}\n\t\t\t\t<ActionButton\n\t\t\t\t\tlabel={action.label}\n\t\t\t\t\tvariant={action.variant ?? \'secondary\'}\n\t\t\t\t\thref={action.href}\n\t\t\t\t\tonClick={onAction}\n\t\t\t\t/>\n\t\t\t{/each}',
			'<ActionButton label={actions[0].label} href={actions[0]?.href} onClick={onAction} />'
		);
		const indexedIssues = verifyUi(
			plan,
			JSON.stringify({ files: [{ path: NOTICE_PATH, content: indexedNotice }] }),
			undefined,
			new Map([[CHILD_PATH, new Set(['label', 'variant', 'busyLabel', 'disabledReason', 'href', 'onClick'])]]),
			new Set([CHILD_PATH]),
			new Map([[CHILD_PATH, GUARDED_ACTION_BUTTON]])
		);
		expect(indexedIssues.filter((i) => /Unsafe dynamic href/i.test(i))).toEqual([]);

		// Modified expression inside #each is refused.
		const modifiedNotice = realisticInlineNotice.replace('href={action.href}', 'href={"/go/" + action.href}');
		const modifiedIssues = verifyUi(
			plan,
			JSON.stringify({ files: [{ path: NOTICE_PATH, content: modifiedNotice }] }),
			undefined,
			new Map([[CHILD_PATH, new Set(['label', 'variant', 'busyLabel', 'disabledReason', 'href', 'onClick'])]]),
			new Set([CHILD_PATH]),
			new Map([[CHILD_PATH, GUARDED_ACTION_BUTTON]])
		);
		expect(modifiedIssues.some((i) => i.includes('Unsafe dynamic href prop passed to ActionButton'))).toBe(true);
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
		expect(issues.some((i) => i.includes('href={action.href}') && i.includes('locked child'))).toBe(true);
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

	it('refuses a PAGE passing dynamic href={href} or href={action.href} even to a guarded locked child', () => {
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
		expect(issues.some((i) => i.includes('Undeclared component ActionButton'))).toBe(false);
		expect(issues.some((i) => i.includes('Unsafe dynamic href prop passed to ActionButton'))).toBe(true);

		const loopPlan = makeRealInlineNoticePlan('page');
		const loopPage = `<script lang="ts">
	import ActionButton from '../components/ActionButton.svelte';
	let { message, tone = 'info', busy = false, actions = [], onAction }: {
		message: string;
		tone?: string;
		busy?: boolean;
		actions?: Array<{ id: string; label: string; href?: string | null }>;
		onAction?: () => void;
	} = $props();
</script>
<main class="in-notice" data-tone={tone} aria-busy={busy ? 'true' : undefined}>
	<p data-field="message">{message}</p>
	<div class="in-actions" data-field="actions">
		{#each actions as action (action.id)}
			<ActionButton label={action.label} href={action.href} onClick={onAction} />
		{/each}
	</div>
</main>`;
		const loopIssues = verifyUi(
			loopPlan,
			JSON.stringify({ files: [{ path: PAGE_PATH, content: loopPage }] }),
			undefined,
			new Map([[CHILD_PATH, new Set(['label', 'variant', 'busyLabel', 'disabledReason', 'href', 'onClick'])]]),
			new Set([CHILD_PATH]),
			new Map([[CHILD_PATH, GUARDED_ACTION_BUTTON]])
		);
		expect(loopIssues.some((i) => i.includes('Undeclared component ActionButton'))).toBe(false);
		expect(loopIssues.some((i) => i.includes('Unsafe dynamic href prop passed to ActionButton'))).toBe(true);
	});

	it('passes full runPinPreflight for InlineNotice pin shape with locked ActionButton + ActionButton.types.ts', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'inline-notice-preflight-'));
		tempDirs.push(dir);
		const buildDir = join(dir, 'builds', '140700', 'ActionButton', 'resume-141610');
		mkdirSync(buildDir, { recursive: true });
		const acceptedReceipt = {
			status: 'passed',
			actions: [
				{
					action: 'module-tests:invoke',
					request: {
						part: JSON.stringify({
							files: [
								{ path: CHILD_PATH, content: GUARDED_ACTION_BUTTON },
								{ path: CHILD_TYPES_PATH, content: GUARDED_ACTION_BUTTON_TYPES }
							]
						})
					}
				}
			]
		};
		writeFileSync(join(buildDir, 'run-receipt.json'), JSON.stringify(acceptedReceipt));
		const acceptedList = join(dir, 'v13.txt');
		writeFileSync(acceptedList, 'ActionButton 140700/ActionButton/resume-141610\n');
		process.env.HARNESS_ACCEPTED_LIST_PATH = acceptedList;
		process.env.HARNESS_ACCEPTED_BUILDS_DIR = join(dir, 'builds');

		const plan = makeRealInlineNoticePlan('component');
		const result = await runPinPreflight({
			root: dir,
			page: 'InlineNotice',
			approvedPlan: {
				schemaVersion: 1,
				name: 'InlineNotice',
				kind: 'component',
				parts: ['InlineNotice'],
				uiWiring: plan
			}
		});
		expect(result.issues.filter((i) => /Unsafe dynamic href|unresolved props type|Prop contract failed/i.test(i))).toEqual([]);
	});

	it('names the #each and indexed forwarding forms and same-tab internal "/" links in plainRouteInstruction', () => {
		const instruction = plainRouteInstruction(makeRealInlineNoticePlan('component'));
		expect(instruction).toContain('href={action.href}');
		expect(instruction).toContain('href={actions[0]?.href}');
		expect(instruction).toContain('locked child component');
		expect(instruction).toContain('internal "/..." links stay in the same tab without target');
		expect(instruction).toContain('<a href={href}>...</a>');
		expect(instruction).toContain('<a href={href} target="_blank" rel="noopener noreferrer">...</a>');

		const splitTargetButton = `<script lang="ts">
	let { label, href }: { label: string; href?: string | null } = $props();
</script>
{#if typeof href === 'string' && href.startsWith('https://')}
	<a href={href} target="_blank" rel="noopener noreferrer">{label}</a>
{:else if typeof href === 'string' && href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/\\\\')}
	<a href={href}>{label}</a>
{:else}
	<button type="button">{label}</button>
{/if}`;
		expect(childSourceSafelyGuardsHrefProp(splitTargetButton, 'href')).toBe(true);
	});
});
