import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
	CHAT_SHARED_BUILDING_BLOCKS,
	CHAT_SHARED_CARD_RULES,
	DEFAULT_CHAT_AGENT_NAME,
	dependentsOfChatBuildingBlock
} from '../src/configs/agents-providers/chatSharedPartsConfig';
import {
	formatRequiredFilesPrompt,
	mergeUiBundleFiles,
	resolveAcceptedCatalogFiles,
	type AcceptedCatalogSeed
} from '../src/commands/development-tooling/factory-command/uiWiringBundleMerge';
import {
	checkChatSharedParts,
	checkNoFixedAgentInChat
} from '../src/commands/development-tooling/factory-command/uiWiringChatSharedParts';
import { collectWiringConsistencyIssues } from '../src/commands/development-tooling/factory-command/uiWiringCountParity';
import { runPinPreflight } from '../src/commands/development-tooling/factory-command/uiWiringPinPreflight';
import type { PlanShape } from '../src/commands/development-tooling/factory-command/uiWiringPinPreflight.types';

const CARD_PATH = 'packages/reports/src/built/components/DraftReplyCard.svelte';
const ACTION_BTN_PATH = 'packages/reports/src/built/components/ActionButton.svelte';
const STATUS_PILL_PATH = 'packages/reports/src/built/components/StatusPill.svelte';

describe('chat shared building blocks check, locked seeds, and dependent card list', () => {
	it('fails on a DraftReplyCard that renders its own raw button and pill instead of shared building blocks', () => {
		const inlineBadDraftCard = `<script lang="ts">
			let { subject = 'Draft reply', body = 'Hello from sample card', status = 'ready', onSend = () => {} } = $props();
		</script>
		<section class="draft-card">
			<header>
				<h2>{subject}</h2>
				<span class="draft-pill" data-field="status">{status}</span>
			</header>
			<p>{body}</p>
			<button type="button" class="draft-send" onclick={onSend}>Send</button>
		</section>
		<style>
			.draft-pill { display: inline-flex; padding: 2px 10px; border-radius: 999px; font-size: 12px; }
			.draft-send { padding: 8px 14px; border-radius: 8px; }
		</style>`;
		const plan = {
			components: [
				CARD_PATH,
				...CHAT_SHARED_CARD_RULES.DraftReplyCard.blocks.map(
					(b) => `packages/reports/src/built/components/${b}.svelte`
				)
			],
			bindings: []
		};
		const res = checkChatSharedParts(CARD_PATH, inlineBadDraftCard, plan);
		expect(res.issues.some((i) => /raw <button> is forbidden/i.test(i))).toBe(true);
		expect(res.issues.some((i) => /custom pill style|status field/i.test(i))).toBe(true);
		expect(res.issues.some((i) => /does not use required building block <ActionButton>/i.test(i))).toBe(true);
	});

	it('passes for a card using ActionButton and StatusPill (and allows round pictures, avatars, and input fields)', () => {
		const cleanCard = `<script lang="ts">
			import ActionButton from './ActionButton.svelte';
			import StatusPill from './StatusPill.svelte';
			import InlineNotice from './InlineNotice.svelte';
			import ChatCardShell from './ChatCardShell.svelte';
			let { title = '', status = 'ready', photoUrl = '', query = '', onSend = () => {} } = $props();
		</script>
		<ChatCardShell {title}>
			<img class="round-photo" src={photoUrl} alt="Preview" />
			<div class="user-avatar"></div>
			<input class="search-field" type="text" value={query} />
			<StatusPill {status} />
			<InlineNotice text="All good" />
			<ActionButton label="Send" onclick={onSend} />
		</ChatCardShell>
		<style>
			.round-photo { border-radius: 999px; width: 120px; height: 80px; object-fit: cover; }
			.user-avatar { border-radius: 9999px; width: 40px; height: 40px; }
			.search-field { border-radius: 999px; padding: 8px 14px; }
		</style>`;
		const plan = {
			components: [
				'packages/reports/src/built/components/PictureCard.svelte',
				ACTION_BTN_PATH,
				STATUS_PILL_PATH,
				'packages/reports/src/built/components/InlineNotice.svelte',
				'packages/reports/src/built/components/ChatCardShell.svelte'
			]
		};
		const res = checkChatSharedParts('packages/reports/src/built/components/PictureCard.svelte', cleanCard, plan);
		expect(res.issues).toEqual([]);
		expect(res.warnings).toEqual([]);
	});

	it('catches raw input buttons, role="button", HtmlButton/HtmlInputButton, own status elements, and custom pill CSS via AST', () => {
		const badCard = `<script lang="ts">
			import HtmlButton from './HtmlButton.svelte';
			import HtmlInputButton from './HtmlInputButton.svelte';
			let { status = 'draft' } = $props();
		</script>
		<input type="submit" value="Send" />
		<div role="button">Tap</div>
		<HtmlButton>Go</HtmlButton>
		<HtmlInputButton />
		<span data-field="status">{status}</span>
		<span class="custom-badge">New</span>
		<style>
			.custom-badge { display: inline-flex; padding: 2px 10px; border-radius: 999px; font-size: 12px; }
		</style>`;
		const res = checkChatSharedParts('packages/reports/src/built/components/PurchaseCard.svelte', badCard);
		expect(res.issues.some((i) => /raw <input type="submit">/i.test(i))).toBe(true);
		expect(res.issues.some((i) => /role="button"/i.test(i))).toBe(true);
		expect(res.issues.some((i) => /direct <HtmlButton>/i.test(i))).toBe(true);
		expect(res.issues.some((i) => /direct <HtmlInputButton>/i.test(i))).toBe(true);
		expect(res.issues.some((i) => /status field "status"/i.test(i))).toBe(true);
		expect(res.issues.some((i) => /custom pill style "\.custom-badge"/i.test(i))).toBe(true);
	});

	it('exempts base primitives (ActionButton/StatusPill), enforces composite blocks, retires ChiefOfStaffWidget, and enforces MessageCard/AnswerOptionsCard', () => {
		const blockSrc = `<button type="button">OK</button><span class="pill">Ready</span><style>.pill{border-radius:999px;padding:2px 8px;}</style>`;
		const basePrimitives = new Set<string>(['ActionButton', 'StatusPill']);
		for (const block of CHAT_SHARED_BUILDING_BLOCKS) {
			const res = checkChatSharedParts(`packages/reports/src/built/components/${block}.svelte`, blockSrc);
			if (basePrimitives.has(block)) expect(res.issues).toEqual([]);
			else expect(res.issues.length).toBeGreaterThan(0);
		}

		// ChiefOfStaffWidget is retired (no conversion to building blocks).
		expect('ChiefOfStaffWidget' in CHAT_SHARED_CARD_RULES).toBe(false);
		expect(CHAT_SHARED_CARD_RULES.MessageCard?.mode).toBe('enforce');
		expect(CHAT_SHARED_CARD_RULES.AnswerOptionsCard?.mode).toBe('enforce');

		expect(checkChatSharedParts('packages/reports/src/built/components/MessageCard.svelte', blockSrc).issues.length).toBeGreaterThan(0);
		expect(checkChatSharedParts('packages/reports/src/built/components/AnswerOptionsCard.svelte', blockSrc).issues.length).toBeGreaterThan(0);
	});

	it('rejects fixed agent names/ids ("Chief of Staff", "cos", chiefOfStaff prop) in dock, AgentChat, and MessageCard', () => {
		expect(DEFAULT_CHAT_AGENT_NAME).toBe('Chief of Staff');

		const badChat = `<script lang="ts">
			let { chiefOfStaff = false, agentId = 'cos' } = $props();
			const title = 'Chief of Staff';
		</script>
		<section data-agent-id="cos"><h2>Chief of Staff</h2><input placeholder="Message Chief of Staff" /></section>`;

		for (const path of [
			'packages/reports/src/built/components/AgentChat.svelte',
			'packages/reports/src/built/components/MessageCard.svelte',
			'packages/reports/src/built/components/AgentDock.svelte'
		]) {
			const issues = checkNoFixedAgentInChat(path, badChat);
			expect(issues.some((i) => /chiefOfStaff/i.test(i))).toBe(true);
			expect(issues.some((i) => /Chief of Staff/i.test(i))).toBe(true);
			expect(issues.some((i) => /"cos"/i.test(i))).toBe(true);
		}

		const cleanChat = `<script lang="ts">
			import { DEFAULT_CHAT_AGENT_NAME } from '../../../configs/agents-providers/chatSharedPartsConfig';
			let { agents = [], selectedAgent = null, openDock = () => {} } = $props();
			const initial = agents.find((a: { name: string }) => a.name === DEFAULT_CHAT_AGENT_NAME) ?? agents[0];
		</script>
		<section data-agent-id={selectedAgent?.id}><h2>{selectedAgent?.name}</h2></section>`;
		expect(checkNoFixedAgentInChat('packages/reports/src/built/components/AgentChat.svelte', cleanChat)).toEqual([]);
		expect(checkNoFixedAgentInChat('packages/reports/src/built/components/AgentDock.svelte', cleanChat)).toEqual([]);
		// Stopgap ChiefOfStaffWidget is not checked by the generic chat rule.
		expect(checkNoFixedAgentInChat('packages/reports/src/built/components/ChiefOfStaffWidget.svelte', badChat)).toEqual([]);
	});

	it('locks accepted building blocks on merge: ignores model edits and reports violation with hash', () => {
		const acceptedBtn = `<script lang="ts">let { label = '' } = $props();</script><button type="button">{label}</button>`;
		const sha256 = createHash('sha256').update(acceptedBtn).digest('hex');
		const lockedSeeds = new Map<string, AcceptedCatalogSeed>([
			[ACTION_BTN_PATH, { content: acceptedBtn, sourceBuild: '110500/ActionButton', sha256, locked: true }]
		]);

		const prompt = formatRequiredFilesPrompt([CARD_PATH, ACTION_BTN_PATH], lockedSeeds);
		expect(prompt).toContain('LOCKED accepted sub-parts');
		expect(prompt).toContain(sha256.slice(0, 12));

		const modelAttempt = JSON.stringify({
			files: [
				{ path: CARD_PATH, content: '<div>card</div>' },
				{ path: ACTION_BTN_PATH, content: '<button>HACKED</button>' }
			]
		});
		const merged = mergeUiBundleFiles(new Map(), modelAttempt, lockedSeeds);
		expect(merged).not.toBeNull();
		expect(merged!.files.get(ACTION_BTN_PATH)).toBe(acceptedBtn);
		expect(merged!.ignoredLockedPaths).toEqual([ACTION_BTN_PATH]);
		expect(merged!.lockedViolations[0]).toContain(sha256.slice(0, 12));
	});

	it('lists every composite block and card that must be rebuilt when a building block changes', () => {
		const actionDeps = dependentsOfChatBuildingBlock('ActionButton');
		expect(actionDeps.affectedBlocks).toEqual(['InlineNotice', 'UndoBar', 'QuotedMessage', 'RecipientRows']);
		expect(actionDeps.affectedCards).toContain('DraftReplyCard');
		expect(actionDeps.affectedCards).toContain('AgentChat');
		expect(actionDeps.affectedCards).toContain('MessageCard');
		expect(actionDeps.affectedCards).toContain('AnswerOptionsCard');
		expect(actionDeps.affectedCards).not.toContain('ChiefOfStaffWidget');
		expect(actionDeps.affectedCards).toHaveLength(9);

		const headerDeps = dependentsOfChatBuildingBlock('SourceHeader');
		expect(headerDeps.affectedBlocks).toEqual([]);
		expect(headerDeps.affectedCards).toEqual(['DraftReplyCard', 'DraftEditor']);

		const pillDeps = dependentsOfChatBuildingBlock('StatusPill');
		expect(pillDeps.affectedBlocks).toEqual(['SourceHeader']);
		expect(pillDeps.affectedCards).toHaveLength(9);
	});

	it('enforces shared building blocks on composite blocks themselves (fails SourceHeader 112615 raw pill)', () => {
		const badSourceHeader = `<script lang="ts">let { appName = 'Gmail', account = 'sam@example.com', statusLabel = 'Ready', statusTone = 'success' } = $props();</script>
		<div class="sh-row"><span>{appName}</span><span>{account}</span><span class="sp-pill sh-status" data-tone={statusTone}>{statusLabel}</span></div>
		<style>.sp-pill{border-radius:999px;padding:3px 9px;display:inline-flex}</style>`;
		const badRes = checkChatSharedParts('packages/reports/src/built/components/SourceHeader.svelte', badSourceHeader);
		expect(badRes.issues.some((i) => /StatusPill/.test(i))).toBe(true);

		const goodSourceHeader = `<script lang="ts">import StatusPill from './StatusPill.svelte'; let { appName = 'Gmail', account = 'sam@example.com', statusLabel = 'Ready', statusTone = 'success' } = $props();</script>
		<div class="sh-row"><span>{appName}</span><span>{account}</span><StatusPill label={statusLabel} tone={statusTone} /></div>`;
		expect(checkChatSharedParts('packages/reports/src/built/components/SourceHeader.svelte', goodSourceHeader).issues).toEqual([]);

		const badUndoBar = `<script lang="ts">let { message = 'Discarding.', onUndo = () => {} } = $props();</script>
		<div class="ub-bar"><span>{message}</span><button type="button" onclick={onUndo}>Undo</button></div>`;
		const badUndoRes = checkChatSharedParts('packages/reports/src/built/components/UndoBar.svelte', badUndoBar);
		expect(badUndoRes.issues.some((i) => /ActionButton/.test(i))).toBe(true);

		const goodUndoBar = `<script lang="ts">import ActionButton from './ActionButton.svelte'; let { message = 'Discarding.', state = 'running', onUndo = () => {} } = $props();</script>
		<div class="ub-bar" data-field="state" data-state={state}><span data-field="message">{message}</span><ActionButton label="Undo" onClick={onUndo} /></div>`;
		expect(checkChatSharedParts('packages/reports/src/built/components/UndoBar.svelte', goodUndoBar).issues).toEqual([]);

		const pillUndoBar = `<script lang="ts">import ActionButton from './ActionButton.svelte'; let { message = 'Discarding.', onUndo = () => {} } = $props();</script>
		<div class="ub-bar"><span>{message}</span><span class="pill">Running</span><ActionButton label="Undo" onClick={onUndo} /></div>`;
		expect(checkChatSharedParts('packages/reports/src/built/components/UndoBar.svelte', pillUndoBar).issues.some((i) => /StatusPill/.test(i))).toBe(true);
	});

	it('requires ariaLabel on ActionButton when label has no letters (source check and pin preflight)', () => {
		const plan = { components: ['packages/reports/src/built/components/AgentChat.svelte', ACTION_BTN_PATH] };
		const missingAria = `<script lang="ts">import ActionButton from './ActionButton.svelte'; let { close = () => {} } = $props();</script>
		<ActionButton label="×" onclick={close} />`;
		const badSrc = checkChatSharedParts('packages/reports/src/built/components/AgentChat.svelte', missingAria, plan);
		expect(badSrc.issues.some((i) => /ariaLabel/i.test(i))).toBe(true);

		const withAria = `<script lang="ts">import ActionButton from './ActionButton.svelte'; let { close = () => {} } = $props();</script>
		<ActionButton label="×" ariaLabel="Close chat" onclick={close} />`;
		expect(checkChatSharedParts('packages/reports/src/built/components/AgentChat.svelte', withAria, plan).issues).toEqual([]);

		const badPlan = {
			target: 'ActionButton',
			bindings: [],
			states: [{ name: 'icon', fixtureProps: { 'packages/reports/src/built/components/ActionButton.svelte': { label: '‹', ariaLabel: null } } }]
		} as unknown as PlanShape;
		expect(collectWiringConsistencyIssues(badPlan).some((i) => /ariaLabel/i.test(i))).toBe(true);

		const goodPlan = {
			target: 'ActionButton',
			bindings: [],
			states: [{ name: 'icon', fixtureProps: { 'packages/reports/src/built/components/ActionButton.svelte': { label: '‹', ariaLabel: 'Back' } } }]
		} as unknown as PlanShape;
		expect(collectWiringConsistencyIssues(goodPlan)).toEqual([]);
	});

	it('locks companion .types.ts alongside accepted ActionButton.svelte in resolveAcceptedCatalogFiles', () => {
		const fs = require('node:fs');
		const os = require('node:os');
		const path = require('node:path');
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-lock-two-files-'));
		const buildsDir = path.join(tmp, 'builds');
		const runDir = path.join(buildsDir, '140700/ActionButton/resume-140720');
		fs.mkdirSync(runDir, { recursive: true });
		const abSvelte = `<script lang="ts">import type { ActionButtonProps } from './ActionButton.types'; let { label, variant, busyLabel, disabledReason, href, ariaLabel, onClick }: ActionButtonProps = $props();</script><button type="button" onclick={onClick}>{label}</button>`;
		const abTypes = `export interface ActionButtonProps { label: unknown; variant: unknown; busyLabel: unknown; disabledReason: unknown; href: unknown; ariaLabel: unknown; onClick: () => void; }`;
		fs.writeFileSync(
			path.join(runDir, 'run-receipt.json'),
			JSON.stringify({
				status: 'passed',
				actions: [{ action: 'part-tester:run', request: { part: JSON.stringify({ files: [{ path: ACTION_BTN_PATH, content: abSvelte }, { path: ACTION_BTN_PATH.replace('.svelte', '.types.ts'), content: abTypes }] }) } }]
			})
		);
		const listPath = path.join(tmp, 'v13.txt');
		fs.writeFileSync(listPath, 'ActionButton 140700/ActionButton/resume-140720 61a3a6dd91\n');
		const prevList = process.env.HARNESS_ACCEPTED_LIST_PATH;
		const prevBuilds = process.env.HARNESS_ACCEPTED_BUILDS_DIR;
		process.env.HARNESS_ACCEPTED_LIST_PATH = listPath;
		process.env.HARNESS_ACCEPTED_BUILDS_DIR = buildsDir;
		try {
			const props = ['label', 'variant', 'busyLabel', 'disabledReason', 'href', 'ariaLabel', 'onClick'];
			const plan = {
				target: 'InlineNotice',
				bindings: props.map((prop) => ({ component: ACTION_BTN_PATH, kind: prop === 'onClick' ? 'action' : 'field', prop }))
			};
			const seeded = resolveAcceptedCatalogFiles(tmp, plan as never);
			expect(seeded.get(ACTION_BTN_PATH)?.locked).toBe(true);
			expect(seeded.get(ACTION_BTN_PATH.replace('.svelte', '.types.ts'))?.locked).toBe(true);
			expect(seeded.get(ACTION_BTN_PATH.replace('.svelte', '.types.ts'))?.content).toBe(abTypes);
		} finally {
			if (prevList === undefined) delete process.env.HARNESS_ACCEPTED_LIST_PATH; else process.env.HARNESS_ACCEPTED_LIST_PATH = prevList;
			if (prevBuilds === undefined) delete process.env.HARNESS_ACCEPTED_BUILDS_DIR; else process.env.HARNESS_ACCEPTED_BUILDS_DIR = prevBuilds;
			fs.rmSync(tmp, { recursive: true, force: true });
		}
	});

	it('runPinPreflight accepts InlineNotice with locked guarded ActionButton and refuses without an accepted button', async () => {
		const fs = require('node:fs');
		const os = require('node:os');
		const path = require('node:path');
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'preflight-locked-ab-'));
		const buildsDir = path.join(tmp, 'builds');
		const runDir = path.join(buildsDir, '140700/ActionButton/resume-141610');
		fs.mkdirSync(runDir, { recursive: true });
		const abSvelte = `<script lang="ts">import type { ActionButtonProps } from './ActionButton.types'; let { label, variant, busyLabel, disabledReason, href, ariaLabel, onClick }: ActionButtonProps = $props();</script><div data-part="ActionButton">{#if typeof href === 'string' && (href.startsWith('https://') || (href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/\\\\')))}<a class="ab-btn--link" data-field="href" {href} target="_blank" rel="noopener noreferrer">{label}</a>{:else}<button type="button" class="ab-btn" data-field="label" data-variant={variant} data-busy={busyLabel} aria-label={ariaLabel} data-action="onClick" onclick={onClick}>{busyLabel ?? label}</button>{/if}{#if disabledReason}<p class="ab-reason" data-field="disabledReason">{disabledReason}</p>{/if}</div>`;
		const abTypes = `export interface ActionButtonProps { label: unknown; variant: unknown; busyLabel: unknown; disabledReason: unknown; href: unknown; ariaLabel: unknown; onClick: () => void; }`;
		fs.writeFileSync(
			path.join(runDir, 'run-receipt.json'),
			JSON.stringify({
				status: 'passed',
				actions: [{ action: 'module-tests:invoke', request: { part: JSON.stringify({ files: [{ path: ACTION_BTN_PATH, content: abSvelte }, { path: ACTION_BTN_PATH.replace('.svelte', '.types.ts'), content: abTypes }] }) } }]
			})
		);
		const listWithBtn = path.join(tmp, 'v13.txt');
		const listEmpty = path.join(tmp, 'empty.txt');
		fs.writeFileSync(listWithBtn, 'ActionButton 140700/ActionButton/resume-141610 ff5db47611\n');
		fs.writeFileSync(listEmpty, '');

		const noticePath = 'packages/reports/src/built/components/InlineNotice.svelte';
		const b = (component: string, kind: 'field' | 'action', selector: string, prop: string) => ({
			kind, selector, label: prop, component, prop, factory: 'ui-local', step: prop, port: prop, apiRequest: 'local only', module: `output/built-factories/ui-local/steps/${prop}/${prop}.ts`
		});
		const approvedPlan = {
			uiWiring: {
				target: 'InlineNotice',
				kind: 'component',
				bindings: [
					b(noticePath, 'field', 'div.in-notice', 'message'),
					b(noticePath, 'field', 'div.in-notice[data-tone]', 'tone'),
					b(noticePath, 'field', 'div.in-notice[aria-busy]', 'busy'),
					b(noticePath, 'field', 'div.in-actions', 'actions'),
					b(noticePath, 'action', 'button.in-act', 'onAction'),
					b(ACTION_BTN_PATH, 'field', 'button.ab-btn', 'label'),
					b(ACTION_BTN_PATH, 'field', 'button.ab-btn[data-variant]', 'variant'),
					b(ACTION_BTN_PATH, 'field', 'button.ab-btn[data-busy]', 'busyLabel'),
					b(ACTION_BTN_PATH, 'field', 'p.ab-reason', 'disabledReason'),
					b(ACTION_BTN_PATH, 'field', 'a.ab-btn--link', 'href'),
					b(ACTION_BTN_PATH, 'field', 'button.ab-btn[aria-label]', 'ariaLabel'),
					b(ACTION_BTN_PATH, 'action', 'button.ab-btn', 'onClick')
				],
				states: [
					{ name: 'populated', when: 'Ready', shows: 'Notice', fixtureProps: { [noticePath]: { message: 'Check Mac', tone: 'info', busy: false, actions: [{ id: 'retry', label: 'Try again', variant: 'secondary' }] } } }
				],
				issues: []
			}
		};

		const noticeWithLink = `<script lang="ts">
			import ActionButton from './ActionButton.svelte';
			let { message, tone = 'info', busy = false, actions = [], onAction }: {
				message: string;
				tone?: string;
				busy?: boolean;
				actions?: Array<{ id: string; label: string; variant?: string; href?: string | null }>;
				onAction?: () => void;
			} = $props();
		</script>
		<div class="in-notice" data-tone={tone} aria-busy={busy ? 'true' : undefined}>
			<p data-field="message">{message}</p>
			<div class="in-actions" data-field="actions">
				{#each actions.slice(0, 2) as action (action.id)}
					<ActionButton label={action.label} href={action.href} onClick={onAction} />
				{/each}
			</div>
		</div>`;
		const minimalSample = {
			files: [{ path: noticePath, content: noticeWithLink }],
			reused: [ACTION_BTN_PATH]
		};

		const prevList = process.env.HARNESS_ACCEPTED_LIST_PATH;
		const prevBuilds = process.env.HARNESS_ACCEPTED_BUILDS_DIR;
		process.env.HARNESS_ACCEPTED_BUILDS_DIR = buildsDir;
		try {
			process.env.HARNESS_ACCEPTED_LIST_PATH = listWithBtn;
			const withLocked = await runPinPreflight({ root: process.cwd(), page: 'InlineNotice', approvedPlan, minimalSample });
			expect(withLocked.issues.filter((i) => /Unsafe dynamic href/i.test(i))).toEqual([]);

			process.env.HARNESS_ACCEPTED_LIST_PATH = listEmpty;
			const withoutLocked = await runPinPreflight({ root: process.cwd(), page: 'InlineNotice', approvedPlan, minimalSample });
			expect(withoutLocked.ok).toBe(false);
			expect(withoutLocked.issues.some((i) => /Unsafe dynamic href/i.test(i))).toBe(true);
		} finally {
			if (prevList === undefined) delete process.env.HARNESS_ACCEPTED_LIST_PATH; else process.env.HARNESS_ACCEPTED_LIST_PATH = prevList;
			if (prevBuilds === undefined) delete process.env.HARNESS_ACCEPTED_BUILDS_DIR; else process.env.HARNESS_ACCEPTED_BUILDS_DIR = prevBuilds;
			fs.rmSync(tmp, { recursive: true, force: true });
		}
	});
});
