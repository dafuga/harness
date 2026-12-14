import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	CHAT_SHARED_BUILDING_BLOCKS,
	CHAT_SHARED_CARD_RULES,
	dependentsOfChatBuildingBlock
} from '../src/configs/agents-providers/chatSharedPartsConfig';
import {
	formatRequiredFilesPrompt,
	mergeUiBundleFiles,
	type AcceptedCatalogSeed
} from '../src/commands/development-tooling/factory-command/uiWiringBundleMerge';
import { checkChatSharedParts } from '../src/commands/development-tooling/factory-command/uiWiringChatSharedParts';

const ROOT = process.cwd();
const OLD_DRAFT_REPLY_CARD = join(
	ROOT,
	'output/ember/opus/builds/103800/DraftReplyCard/rejected/0/packages/reports/src/built/components/DraftReplyCard.svelte'
);

const CARD_PATH = 'packages/reports/src/built/components/DraftReplyCard.svelte';
const ACTION_BTN_PATH = 'packages/reports/src/built/components/ActionButton.svelte';
const STATUS_PILL_PATH = 'packages/reports/src/built/components/StatusPill.svelte';

describe('chat shared building blocks check, locked seeds, and dependent card list', () => {
	it('fails on the old DraftReplyCard 103800 (has its own buttons and pills)', () => {
		const oldSrc = readFileSync(OLD_DRAFT_REPLY_CARD, 'utf8');
		const plan = {
			components: [
				CARD_PATH,
				...CHAT_SHARED_CARD_RULES.DraftReplyCard.blocks.map(
					(b) => `packages/reports/src/built/components/${b}.svelte`
				)
			],
			bindings: []
		};
		const res = checkChatSharedParts(CARD_PATH, oldSrc, plan);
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

	it('exempts building blocks themselves and reports (does not fail) ChiefOfStaffWidget', () => {
		const blockSrc = `<button type="button">OK</button><span class="pill">Ready</span><style>.pill{border-radius:999px;padding:2px 8px;}</style>`;
		for (const block of CHAT_SHARED_BUILDING_BLOCKS) {
			const res = checkChatSharedParts(`packages/reports/src/built/components/${block}.svelte`, blockSrc);
			expect(res.issues).toEqual([]);
		}

		const cosRes = checkChatSharedParts('packages/reports/src/built/components/ChiefOfStaffWidget.svelte', blockSrc);
		expect(cosRes.issues).toEqual([]);
		expect(cosRes.warnings.length).toBeGreaterThan(0);
	});

	it('locks accepted building blocks on merge: ignores model edits and reports violation with hash', () => {
		const acceptedBtn = `<script lang="ts">let { label = '' } = $props();</script><button type="button">{label}</button>`;
		const sha256 = createHash('sha256').update(acceptedBtn).digest('hex');
		const lockedSeeds = new Map<string, AcceptedCatalogSeed>([
			[ACTION_BTN_PATH, { content: acceptedBtn, sourceBuild: '110500/ActionButton', sha256, locked: true }]
		]);

		const prompt = formatRequiredFilesPrompt([CARD_PATH, ACTION_BTN_PATH], lockedSeeds);
		expect(prompt).toContain('LOCKED accepted building blocks');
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
		expect(actionDeps.affectedBlocks).toEqual(['InlineNotice', 'UndoBar']);
		expect(actionDeps.affectedCards).toContain('DraftReplyCard');
		expect(actionDeps.affectedCards).toContain('AgentChat');
		expect(actionDeps.affectedCards).toHaveLength(8);

		const headerDeps = dependentsOfChatBuildingBlock('SourceHeader');
		expect(headerDeps.affectedBlocks).toEqual([]);
		expect(headerDeps.affectedCards).toEqual(['DraftReplyCard', 'DraftEditor']);

		const pillDeps = dependentsOfChatBuildingBlock('StatusPill');
		expect(pillDeps.affectedBlocks).toEqual(['SourceHeader']);
		expect(pillDeps.affectedCards).toHaveLength(8);
	});
});
