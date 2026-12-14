import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { executeStateReach, type UiStateReach } from '../src/commands/development-tooling/factory-command/factoryRunUiStateReach';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const ROOT = join(import.meta.dirname, '..');

const GOOD_CHIEF_WIDGET = `<script lang="ts">
import { timeLabel } from '$reports/helpers/strings/formatTime';
let {
	messages = [],
	session = null,
	computers = [],
	draft = '',
	onDraftChange = () => {},
	sendChiefMessage = () => {},
	close = () => {}
}: {
	messages?: { id: string; author: string; text: string; time: string; deliveryState: string }[];
	session?: { actor: string; configured: boolean; clientId: string; emailProof: string | null } | null;
	computers?: { hostId: string; name: string; online: boolean }[];
	draft?: string;
	onDraftChange?: (value: string) => void;
	sendChiefMessage?: (payload: { id: string; text: string }) => Promise<unknown> | unknown;
	close?: () => void;
} = $props();

let draftText = $state(draft);
let sending = $state(false);
let sent = $state(false);
let errorMsg = $state<string | null>(null);
let pendingId = $state('');
let inputEl: HTMLTextAreaElement | null = null;

const canSend = $derived(!sending && draftText.trim().length > 0);

function handleDraftInput() {
	errorMsg = null;
	onDraftChange(draftText);
}

async function handleSend() {
	if (sending || !draftText.trim()) return;
	sending = true;
	errorMsg = null;
	pendingId = pendingId || 'msg-' + String(messages.length + 1);
	try {
		await sendChiefMessage({ id: pendingId, text: draftText.trim() });
		sent = true;
		draftText = '';
		pendingId = '';
	} catch (err) {
		errorMsg = err instanceof Error ? err.message : 'Send failed';
		inputEl?.focus();
	} finally {
		sending = false;
	}
}
</script>

<main class="cos-shell" data-part="ChiefOfStaffWidget">
	<section class="cos-widget" aria-label="Chief of Staff chat">
		<header class="cos-widget-header" data-field="session">
			<div class="cos-widget-brand">
				<div class="cos-widget-title-wrap">
					<h2 class="cos-widget-title">Chief of Staff</h2>
					<span class="cos-widget-status" data-field="computers">{session?.actor ?? ''} · {computers.length} linked</span>
				</div>
			</div>
			<button type="button" class="cos-close-btn" data-action="close" onclick={close}>×</button>
		</header>
		<div class="cos-messages" data-field="messages">
			{#if messages.length}
				{#each messages as msg (msg.id)}
					<div class="cos-msg"><span class="cos-msg-author">{msg.author}</span><span>{timeLabel(msg.time)}</span><p class="cos-bubble">{msg.text}</p></div>
				{/each}
			{:else}
				<p class="cos-empty-copy">No messages yet.</p>
			{/if}
			{#if sent}<p class="cos-sent">Sent</p>{/if}
			{#if errorMsg}<p class="cos-error">{errorMsg}</p>{/if}
		</div>
		<div class="cos-composer">
			<textarea bind:this={inputEl} bind:value={draftText} class="cos-composer-input" data-field="draft" data-action="onDraftChange" oninput={handleDraftInput} placeholder="Message Chief of Staff"></textarea>
			<button type="button" class="cos-send-btn" data-action="sendChiefMessage" disabled={!canSend} onclick={handleSend}>{sending ? 'Sending...' : 'Send'}</button>
		</div>
	</section>
</main>

<style>
.cos-shell { width: 100%; box-sizing: border-box; font-family: inherit; }
.cos-widget { width: 100%; max-width: 400px; display: flex; flex-direction: column; background: var(--hx-color-surface-card); color: var(--hx-color-text); }
.cos-msg { max-width: 86%; }
@media (max-width: 600px) { .cos-widget { max-width: 100%; } }
</style>`;

const GOOD_NEEDS_YOU_PAGE = `<script lang="ts">
import PageHeading from '../components/PageHeading.svelte';
import AskAnswerForm from '../components/AskAnswerForm.svelte';
let {
	ask = null,
	submitAnswer = () => {}
}: {
	ask?: { id?: string; itemId: string; title: string; question: string; options: { label: string; effect?: string; recommended?: boolean }[]; confirm?: string | null } | null;
	submitAnswer?: (payload: { itemId: string; option: number; confirmed?: true }) => Promise<unknown> | unknown;
} = $props();

let selected = $state<number | null>(null);
let confirming = $state(false);
let sending = $state(false);
let sent = $state(false);
let errorMsg = $state<string | null>(null);
let lastItemId = $state(ask?.itemId ?? '');

$effect(() => {
	const nextId = ask?.itemId ?? '';
	if (nextId !== lastItemId) {
		lastItemId = nextId;
		selected = null;
		confirming = false;
		sent = false;
		errorMsg = null;
	}
});

function handleSelect(index: number) {
	if (sending) return;
	selected = index;
	confirming = false;
	errorMsg = null;
}

async function handleSubmit() {
	if (sending || selected === null || !ask) return;
	if (ask.confirm && !confirming) {
		confirming = true;
		return;
	}
	sending = true;
	errorMsg = null;
	try {
		await submitAnswer({ itemId: ask.itemId, option: selected, ...(ask.confirm ? { confirmed: true } : {}) });
		sent = true;
		confirming = false;
	} catch (err) {
		errorMsg = err instanceof Error ? err.message : 'Submit failed';
	} finally {
		sending = false;
	}
}
</script>

<main class="page" data-part="HubNeedsYouAnswerPage">
	<a id="pg-needs-you" href="/needs-you">← Needs you</a>
	<PageHeading title={ask?.title ?? 'Question not found'} />
	{#if ask}
		<section class="ny-card" data-field="ask">
			<AskAnswerForm question={ask.question} options={ask.options} confirm={ask.confirm ?? ''} />
			{#if confirming}<p class="ny-confirm-banner">Click again to confirm</p>{/if}
			{#if sent}<p class="ny-sent">Answer sent</p>{/if}
			{#if errorMsg}<p class="ny-error">{errorMsg}</p>{/if}
			<button id="pg-submit-answer" type="button" data-action="submitAnswer" disabled={selected === null || sending} onclick={handleSubmit}>{sending ? 'Sending...' : confirming ? 'Confirm answer' : 'Submit answer'}</button>
		</section>
	{:else}
		<p class="empty-state">Question not found.</p>
	{/if}
</main>

<style>
.page { width: 100%; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 24px; font-family: inherit; }
.ny-card { padding: 24px; background: var(--hx-color-surface-card); color: var(--hx-color-text); }
</style>`;

const GOOD_ASK_FORM = `<script lang="ts">
let {
	question = '',
	options = [],
	confirm = ''
}: {
	question?: string;
	options?: { label: string; effect?: string; recommended?: boolean }[];
	confirm?: string | null;
} = $props();

let selectedIndex = $state<number | null>(null);
</script>

<div class="form" data-part="AskAnswerForm">
	{#if question}<p class="ask-question" data-field="question">{question}</p>{/if}
	<ul class="ask-options" data-field="options" role="radiogroup">
		{#each options as opt, i}
			<li><button type="button" class="ny-choice" role="radio" aria-checked={selectedIndex === i} onclick={() => { selectedIndex = i; }}>{opt.label}</button></li>
		{/each}
	</ul>
	{#if confirm}<div id="ny-confirm" data-field="confirm">{confirm}</div>{/if}
</div>

<style>
.form { width: 100%; font-family: inherit; }
</style>`;

const GOOD_FEEDBACK_WIDGET = `<script lang="ts">
let {
	note = '',
	screenshot = '',
	path = '/home',
	submitFeedback = () => {}
}: {
	note?: string;
	screenshot?: string;
	path?: string;
	submitFeedback?: (payload: { screenshot: string; note: string; path: string }) => Promise<unknown> | unknown;
} = $props();

let noteText = $state(note);
let sending = $state(false);
let sent = $state(false);
let errorMsg = $state<string | null>(null);

async function handleSubmit() {
	if (sending) return;
	sending = true;
	errorMsg = null;
	try {
		await submitFeedback({ screenshot, note: noteText.trim() || 'Screenshot feedback', path });
		sent = true;
	} catch (err) {
		errorMsg = err instanceof Error ? err.message : 'Feedback failed';
	} finally {
		sending = false;
	}
}
</script>

<section class="fb-widget" data-part="HubFeedback">
	{#if screenshot}<img class="fb-shot" data-field="screenshot" src={screenshot} alt="Current page" />{/if}
	<span class="fb-path" data-field="path">{path}</span>
	<textarea class="fb-note" data-field="note" bind:value={noteText} placeholder="Add feedback"></textarea>
	{#if sent}<p class="fb-sent">Sent</p>{/if}
	{#if errorMsg}<p class="fb-err">{errorMsg}</p>{/if}
	<button type="button" class="primary" data-action="submitFeedback" disabled={sending} onclick={handleSubmit}>{sending ? 'Sending...' : 'Send feedback'}</button>
</section>

<style>
.fb-widget { width: 100%; max-width: 420px; font-family: inherit; background: var(--hx-color-surface-card); color: var(--hx-color-text); }
</style>`;

describe('interactive component script rules, forbidden APIs, and reach execution', () => {
	it('accepts ChiefOfStaffWidget, NeedsYouAnswer, and FeedbackWidget complete interactive samples in verifyUi', () => {
		const cosWiring = join(ROOT, 'output/ember/opus/builds/021612/ChiefOfStaffWidget/ui-wiring.json');
		if (existsSync(cosWiring)) {
			const plan = { ...JSON.parse(readFileSync(cosWiring, 'utf8')), issues: [] };
			const comp = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';
			expect(verifyUi(plan, JSON.stringify({ files: [{ path: comp, content: GOOD_CHIEF_WIDGET }] }))).toEqual([]);
		}

		const nyaWiring = join(ROOT, 'output/ember/opus/builds/021558/NeedsYouAnswer/ui-wiring.json');
		if (existsSync(nyaWiring)) {
			const plan = { ...JSON.parse(readFileSync(nyaWiring, 'utf8')), issues: [] };
			const reused = new Set(['packages/reports/src/built/components/PageHeading.svelte']);
			const files = [
				{ path: 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte', content: GOOD_NEEDS_YOU_PAGE },
				{ path: 'packages/reports/src/built/components/AskAnswerForm.svelte', content: GOOD_ASK_FORM }
			];
			expect(verifyUi(plan, JSON.stringify({ files }), undefined, undefined, reused)).toEqual([]);
		}

		const fbPlan = {
			version: 1 as const,
			target: 'HubFeedback',
			kind: 'component' as const,
			model: 'test',
			components: [],
			inventory: [
				{ kind: 'field' as const, selector: 'textarea.fb-note', label: 'Note' },
				{ kind: 'action' as const, selector: 'button.primary', label: 'Send feedback' }
			],
			bindings: [
				{ kind: 'field' as const, selector: 'textarea.fb-note', label: 'Note', component: 'packages/reports/src/built/components/HubFeedback.svelte', prop: 'note', factory: 'ui-local', step: 'note', port: 'note', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/note/note.ts', moduleSha256: null, definitionSha256: null },
				{ kind: 'field' as const, selector: 'img.fb-shot', label: 'Screenshot', component: 'packages/reports/src/built/components/HubFeedback.svelte', prop: 'screenshot', factory: 'ui-local', step: 'screenshot', port: 'screenshot', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/screenshot/screenshot.ts', moduleSha256: null, definitionSha256: null },
				{ kind: 'field' as const, selector: 'span.fb-path', label: 'Path', component: 'packages/reports/src/built/components/HubFeedback.svelte', prop: 'path', factory: 'ui-local', step: 'path', port: 'path', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/path/path.ts', moduleSha256: null, definitionSha256: null },
				{ kind: 'action' as const, selector: 'button.primary', label: 'Send feedback', component: 'packages/reports/src/built/components/HubFeedback.svelte', prop: 'submitFeedback', factory: 'SubmitFeedback', step: 'submit-feedback', port: 'screenshot', apiRequest: 'POST /api/feedback', module: 'output/built-factories/SubmitFeedback/steps/submit-feedback/submit-feedback.ts', moduleSha256: null, definitionSha256: null }
			],
			states: [
				{ name: 'populated', when: 'open', shows: 'form' },
				{ name: 'sending', when: 'clicks send', shows: 'sending', reach: { clicks: [{ selector: 'button.primary', doubleClick: true }], action: { prop: 'submitFeedback', outcome: 'pending' as const }, expectedActionCalls: 1 } }
			],
			issues: []
		};
		expect(
			verifyUi(fbPlan, JSON.stringify({ files: [{ path: 'packages/reports/src/built/components/HubFeedback.svelte', content: GOOD_FEEDBACK_WIDGET }] }))
		).toEqual([]);
	});

	it('still refuses fetch, localStorage, setTimeout, undeclared calls in interactive <script>, and $state in non-interactive components', () => {
		const cosWiring = join(ROOT, 'output/ember/opus/builds/021612/ChiefOfStaffWidget/ui-wiring.json');
		if (!existsSync(cosWiring)) return;
		const plan = { ...JSON.parse(readFileSync(cosWiring, 'utf8')), issues: [] };
		const comp = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';

		for (const [label, badLine] of [
			['fetch', "await fetch('/api/hub-home/chat');"],
			['localStorage', "localStorage.setItem('x', '1');"],
			['setTimeout', 'setTimeout(() => {}, 10);'],
			['undeclared', 'secretHelper(draftText);']
		] as const) {
			const badSrc = GOOD_CHIEF_WIDGET.replace('errorMsg = null;', `errorMsg = null; ${badLine}`);
			const issues = verifyUi(plan, JSON.stringify({ files: [{ path: comp, content: badSrc }] }));
			expect(issues.length, `should refuse ${label}`).toBeGreaterThan(0);
		}

		// Non-interactive component (no reach states, no ui-local actions) MUST STILL REFUSE $state
		const staticPlan = {
			version: 1 as const,
			target: 'StaticCard',
			kind: 'component' as const,
			inventory: [{ kind: 'field' as const, selector: 'h2', label: 'Title' }],
			bindings: [
				{ kind: 'field' as const, selector: 'h2', label: 'Title', component: 'packages/reports/src/built/components/StaticCard.svelte', prop: 'title', factory: 'ReadTasks', step: 'read-tasks', port: 'tasks', apiRequest: 'GET /api/tasks', module: 'output/built-factories/ReadTasks/steps/read-tasks/read-tasks.ts', moduleSha256: null, definitionSha256: null }
			],
			states: [{ name: 'populated', when: 'loaded', shows: 'title' }],
			issues: []
		};
		const badStatic = `<script lang="ts">let { title = '' }: { title?: string } = $props(); let extra = $state(false);</script><section data-part="StaticCard"><h2 data-field="title">{title}</h2></section><style>section{width:100%}</style>`;
		expect(
			verifyUi(staticPlan, JSON.stringify({ files: [{ path: 'packages/reports/src/built/components/StaticCard.svelte', content: badStatic }] })).length
		).toBeGreaterThan(0);
	});

	it('executes typing/sending(double-click)/sent/failed(draft-kept) reach steps in Chromium with 0/1/1/1 calls', async () => {
		const browser = await chromium.launch({ headless: true });
		try {
			const page = await browser.newPage();
			const mountChat = async (outcome: 'pending' | 'resolves' | 'rejects') => {
				await page.goto('about:blank');
				await page.setContent(`
					<main data-part="ChiefOfStaffWidget">
						<textarea class="cos-composer-input"></textarea>
						<button type="button" class="cos-send-btn" disabled>Send</button>
						<p class="status"></p>
					</main>
				`);
				await page.addScriptTag({
					content: `
						window.__harnessActionLog = [];
						let sending = false;
						const ta = document.querySelector('textarea.cos-composer-input');
						const btn = document.querySelector('button.cos-send-btn');
						const st = document.querySelector('.status');
						ta.addEventListener('input', () => { btn.disabled = !ta.value.trim() || sending; });
						btn.addEventListener('click', () => {
							if (sending || !ta.value.trim()) return;
							sending = true; btn.disabled = true;
							window.__harnessActionLog.push({ prop: 'sendChiefMessage', args: [{ id: 'msg-1', text: ta.value.trim() }] });
							const mode = ${JSON.stringify(outcome)};
							if (mode === 'pending') { st.textContent = 'Sending...'; return; }
							if (mode === 'resolves') { ta.value = ''; st.textContent = 'Sent'; sending = false; btn.disabled = true; return; }
							st.textContent = 'Failed'; sending = false; btn.disabled = false;
						});
					`
				});
			};

			const cases: Array<[string, 'pending' | 'resolves' | 'rejects', UiStateReach]> = [
				['typing', 'resolves', { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check release' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' }, expectedActionCalls: 0, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Check release' }] }],
				['sending', 'pending', { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check release' }, { selector: 'button.cos-send-btn', doubleClick: true }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'pending' }, expectedActionCalls: 1 }],
				['sent', 'resolves', { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check release' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' }, expectedActionCalls: 1 }],
				['failed', 'rejects', { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Keep draft' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'rejects', rejectMessage: 'Network error' }, expectedActionCalls: 1, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Keep draft' }] }]
			];
			for (const [name, outcome, reach] of cases) {
				await mountChat(outcome);
				await executeStateReach(page, 'ChiefOfStaffWidget', name, reach);
			}
		} finally {
			await browser.close();
		}
	});
});
