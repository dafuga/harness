/**
 * Minimal correct Svelte samples for Hub pins (ChiefOfStaffWidget, NeedsYouAnswer, HubPagesShell).
 * Used as permanent pre-build verifyUi gates so code-part rule contradictions are caught before launching builds.
 */

export const CHIEF_OF_STAFF_MINIMAL_SAMPLE = `<script lang="ts">
	import { timeLabel } from '$reports/helpers/strings/formatTime';
	type Computer = { hostId: string; name: string; online: boolean };
	type ChatMessage = { id: string; author: string; text: string; time: string | number; deliveryState?: string };
	type Session = { actor?: string | null; configured?: boolean; clientId?: string | null; emailProof?: string | null };
	let {
		computers = [],
		messages = [],
		session = {},
		draft = '',
		sampleMode = false,
		loading = false,
		loadError = null,
		close = () => {},
		onDraftChange = () => {},
		sendChiefMessage = () => {},
		onRetry = () => {}
	}: {
		computers?: Computer[];
		messages?: ChatMessage[];
		session?: Session;
		draft?: string;
		sampleMode?: boolean;
		loading?: boolean;
		loadError?: string | null;
		close?: () => void;
		onDraftChange?: (text: string) => void;
		sendChiefMessage?: (payload: { id: string; text: string }) => Promise<{ id?: string; status?: string } | void> | void;
		onRetry?: () => void;
	} = $props();

	let draftText = $state(draft ?? '');
	let sending = $state(false);
	let localMessages = $state<ChatMessage[]>([]);
	let pendingMessageId = $state<string | null>(null);
	let bannerText = $state<string | null>(null);
	let bannerTone = $state<'sample' | 'error' | 'warn' | 'info' | null>(null);
	let listEl: HTMLDivElement | null = null;

	const allMessages = $derived([...messages, ...localMessages]);
	const primaryComputer = $derived(computers[0] ?? null);
	const canSend = $derived(!loading && !sending && draftText.trim().length > 0 && (sampleMode || computers.length > 0));

	$effect(() => {
		if (listEl && allMessages.length >= 0) {
			listEl.scrollTop = listEl.scrollHeight;
		}
	});

	function handleInput(e: Event) {
		const target = e.currentTarget as HTMLTextAreaElement;
		draftText = target.value;
		pendingMessageId = null;
		onDraftChange(draftText);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			close();
		}
	}

	function handleComposerKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			void handleSend();
		}
	}

	async function handleSend(e?: Event) {
		e?.preventDefault();
		const text = draftText.trim();
		if (!text || sending) return;
		if (sampleMode) {
			draftText = '';
			onDraftChange('');
			bannerTone = 'sample';
			bannerText = 'Sample mode: nothing was sent.';
			return;
		}
		sending = true;
		const id = pendingMessageId ?? ('msg-' + String(Date.now()) + '-' + String(Math.floor(Math.random() * 100000)));
		pendingMessageId = id;
		try {
			const res = await sendChiefMessage({ id, text });
			const st = res && typeof res === 'object' ? res.status : 'sent';
			if (st === 'queued' || st === 'sent') {
				localMessages = [...localMessages, { id, author: session?.actor ?? 'You', text, time: Date.now(), deliveryState: st }];
				draftText = '';
				pendingMessageId = null;
				onDraftChange('');
				bannerText = null;
			} else if (st === 'refused') {
				bannerTone = 'error';
				bannerText = 'Not sent: your Mac has not answered recently. Your message is kept.';
			} else {
				bannerTone = 'warn';
				bannerText = 'Delivery unconfirmed. Your message is kept.';
			}
		} catch {
			bannerTone = 'error';
			bannerText = 'Not sent: no connection. Your message is kept.';
		} finally {
			sending = false;
		}
	}
</script>
<section class="cos-widget" role="dialog" aria-label="Chief of Staff chat" data-field="sampleMode" data-sample={sampleMode ? 'true' : undefined} tabindex="-1" onkeydown={handleKeydown}>
	<header class="cos-widget-header" data-actor={session?.actor ?? ''}>
		<h2>Chief of Staff</h2>
		<span class="cos-widget-status" data-field="computers">
			<span class="cos-status-dot" class:online={!sampleMode && !loading && !loadError && Boolean(primaryComputer?.online)}></span>
			{#if loading}Checking your computer...{:else if loadError}Connection unknown{:else if !primaryComputer}No computer linked{:else if sampleMode}Sample {' · '} {primaryComputer.name}{:else}{primaryComputer.name}{' · '}{primaryComputer.online ? 'linked' : 'offline'}{/if}
		</span>
		<button type="button" class="cos-close-btn" data-action="close" onclick={close}>×</button>
	</header>
	<div class="cos-messages" data-field="messages" bind:this={listEl}>
		{#if allMessages.length > 0}
			<div class="cos-date-divider">{timeLabel(allMessages[0].time)}</div>
			{#each allMessages as m (m.id)}
				<article class="cos-bubble">
					<span>{m.author}</span>
					<time>{timeLabel(m.time)}</time>
					<p>{m.text}</p>
					{#if m.deliveryState === 'queued'}<span>Waiting to be delivered</span>{:else if m.deliveryState === 'sent'}<span>Sent</span>{/if}
				</article>
			{/each}
		{:else if !primaryComputer}
			<p>Link your Mac to chat with Chief of Staff.</p>
		{:else}
			<p>No messages yet.</p>
		{/if}
	</div>
	{#if loading}
		<div class="cos-status-banner" data-status="loading" data-field="loading">{loading ? 'Loading Chief of Staff…' : ''}</div>
	{:else if loadError}
		<div class="cos-status-banner" data-status="error" data-field="loadError">
			<span>{loadError}</span>
			<button type="button" class="cos-retry-btn" data-action="onRetry" onclick={onRetry}>Try again</button>
		</div>
	{:else if bannerText}
		<div class="cos-status-banner" data-status={bannerTone ?? 'info'}>
			<span>{bannerText}</span>
		</div>
	{:else if sampleMode}
		<div class="cos-status-banner" data-status="sample">Sample mode: nothing will be sent.</div>
	{/if}
	<div class="cos-composer">
		<textarea class="cos-composer-input" data-field="draft" data-action="onDraftChange" value={draft} oninput={handleInput} onkeydown={handleComposerKeydown} disabled={loading || sending} placeholder="Message Chief of Staff"></textarea>
		<button type="button" class="cos-send-btn" data-action="sendChiefMessage" disabled={!canSend} onclick={handleSend}>Send</button>
	</div>
</section>
<style>
	.cos-widget { width: 100%; display: flex; flex-direction: column; }
	.cos-messages { overflow-y: auto; }
	.cos-send-btn:disabled { background: var(--hx-color-chip-grey); color: var(--hx-color-text-muted); }
</style>`;

export const NEEDS_YOU_ANSWER_FORM_SAMPLE = `<script lang="ts">
	import { linkSegments } from '$reports/utils/strings/linkSegments';
	type Opt = { label: string; effect?: string; recommended?: boolean };
	let {
		question = '',
		options = [],
		confirm = null
	}: {
		question?: string;
		options?: Opt[];
		confirm?: string | null;
	} = $props();

	let selectedOption = $state<string | null>(null);
	let useOther = $state(false);
	let freeText = $state('');
	let textEl: HTMLTextAreaElement | null = null;
	const showCounter = $derived(freeText.length >= 1800);

	$effect(() => {
		if (useOther && textEl) textEl.focus();
	});
</script>
<div class="ask-form">
	<p class="ask-question" data-field="question">
		{#each linkSegments(question) as seg}
			{#if seg.href}<a href={seg.href} target="_blank" rel="noopener noreferrer">{seg.text}</a>{:else}{seg.text}{/if}
		{/each}
	</p>
	<ul class="ask-options" data-field="options">
		{#each options as opt (opt.label)}
			<li class="ask-option-row">
				<button type="button" role="radio" aria-checked={selectedOption === opt.label && !useOther} onclick={() => { selectedOption = opt.label; useOther = false; freeText = ''; }}>
					{opt.label}
				</button>
				{#each linkSegments(opt.effect ?? '') as seg}
					{#if seg.href}<a class="ask-opt-link" href={seg.href} target="_blank" rel="noopener noreferrer">{seg.text}</a>{/if}
				{/each}
			</li>
		{/each}
		<li>
			<button type="button" data-action="selectOther" aria-checked={useOther} onclick={() => { selectedOption = null; useOther = true; }}>Other</button>
		</li>
	</ul>
	{#if useOther}
		<textarea id="ny-free-text" bind:this={textEl} bind:value={freeText}></textarea>
		{#if showCounter}<span>{freeText.length} / 2000</span>{/if}
	{/if}
	{#if confirm}
		<div id="ny-confirm" class="ask-confirm" data-field="confirm">This starts a {confirm}.</div>
	{/if}
</div>
<style>.ask-form { width: 100%; display: flex; flex-direction: column; gap: 16px; }</style>`;

export const HUB_PAGES_SHELL_MINIMAL_SAMPLE = `<script lang="ts">
	import { page } from '$app/state';
	let {
		accountIdentityNameAvatar = 'Sam Example',
		activeScopeWorkPersonal = 'work',
		sampleMode = false,
		sampleNotice = null,
		staleNotice = null,
		agentName = 'Atlas',
		unread = 0,
		account = () => {},
		openDock = () => {},
		morePhone = () => {},
		personalScope = () => {},
		workScope = () => {},
		onDismissNotice = () => {},
		pathname = '/home',
		children
	}: {
		accountIdentityNameAvatar?: string;
		activeScopeWorkPersonal?: string;
		sampleMode?: boolean;
		sampleNotice?: string | null;
		staleNotice?: string | null;
		agentName?: string;
		unread?: number;
		account?: () => void;
		openDock?: () => void;
		morePhone?: () => void;
		personalScope?: () => void;
		workScope?: () => void;
		onDismissNotice?: () => void;
		pathname?: string;
		children?: () => unknown;
	} = $props();

	let moreOpen = $state(false);
	let moreBtn: HTMLButtonElement | null = null;
	function routePathname() {
		try {
			return page.url.pathname;
		} catch {
			return undefined;
		}
	}
	const activePath = $derived.by(() => routePathname() ?? pathname);
	function handleMoreKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			moreOpen = false;
			moreBtn?.focus();
		}
	}
</script>
<div class="shell-root">
	<aside class="sidebar">
		<a id="brand-logo" class="brand" href="/home" data-route="harnessLogoHome">Harness</a>
		<div class="scope" data-field="activeScopeWorkPersonal">
			<button id="scope-work" class="scope-btn" type="button" data-action="workScope" aria-pressed={activeScopeWorkPersonal === 'work'} class:is-active={activeScopeWorkPersonal === 'work'} onclick={workScope}>Work</button>
			<button id="scope-personal" class="scope-btn" type="button" data-action="personalScope" aria-pressed={activeScopeWorkPersonal === 'personal'} class:is-active={activeScopeWorkPersonal === 'personal'} onclick={personalScope}>Personal</button>
		</div>
		<nav>
			<a id="nav-home" class="nav-item" data-route="home" class:is-active={activePath === '/home'} href="/home">Home</a>
			<a id="nav-agents" class="nav-item" data-route="agents" class:is-active={activePath === '/agents'} href="/agents">Agents</a>
			<a id="nav-tasks" class="nav-item" data-route="tasks" class:is-active={activePath === '/tasks'} href="/tasks">Tasks</a>
			<a id="nav-plans" class="nav-item" data-route="plans" class:is-active={activePath === '/plans'} href="/plans">Plans</a>
			<a id="nav-projects" class="nav-item" data-route="projects" class:is-active={activePath === '/projects'} href="/projects">Projects</a>
			<a id="nav-reminders" class="nav-item" data-route="reminders" class:is-active={activePath === '/reminders'} href="/reminders">Reminders</a>
			<a id="nav-scheduled" class="nav-item" data-route="scheduled" class:is-active={activePath === '/scheduled'} href="/scheduled">Scheduled</a>
			<a id="nav-vault" class="nav-item" data-route="vault" class:is-active={activePath === '/vault'} href="/vault">Vault</a>
			<a id="nav-settings" class="nav-item" data-route="settings" class:is-active={activePath === '/settings'} href="/settings">Settings</a>
		</nav>
		<button id="account-btn" class="acct-btn" type="button" data-action="account" onclick={account}>
			<span class="avatar" data-field="accountIdentityNameAvatar">{String(accountIdentityNameAvatar ?? '').trim().split(/\\s+/).slice(0, 2).map((p) => p[0] ?? '').join('').toUpperCase()}</span>
			<span>{accountIdentityNameAvatar}</span>
		</button>
	</aside>
	<main class="shell-main">
		{#if sampleMode}
			<div data-sample-banner={sampleMode ? 'true' : undefined} data-field="sampleMode">Sample mode</div>
		{/if}
		{#if sampleNotice}
			<div data-shell-notice="true" data-field="sampleNotice">
				<span>{sampleNotice}</span>
				<button type="button" data-action="onDismissNotice" onclick={onDismissNotice}>Close</button>
			</div>
		{/if}
		{#if staleNotice}
			<p data-stale-notice="true" data-field="staleNotice" role="status">{staleNotice}</p>
		{/if}
		{@render children?.()}
	</main>
	<button id="chief-btn" class="chief-btn" type="button" data-action="openDock" aria-label={"Open chat with " + agentName} onclick={openDock}>
		<span class="dock-label" data-field="agentName">{agentName}</span>
		{#if unread > 0}<span class="dock-unread" data-field="unread">{unread}</span>{/if}
	</button>
	<button id="nav-more" class="nav-item" type="button" bind:this={moreBtn} data-action="morePhone" onclick={() => { moreOpen = !moreOpen; morePhone(); }}>More</button>
	{#if moreOpen}
		<div class="more-sheet" role="dialog" tabindex="-1" onkeydown={handleMoreKeydown}>More menu</div>
	{/if}
</div>
<style>.shell-root { display: flex; min-height: 100vh; }</style>`;

export type PinMinimalSampleEntry = {
	files: Array<{ path: string; content: string }>;
	reused?: string[];
};

export const NEEDS_YOU_ANSWER_PAGE_SAMPLE = `<script lang="ts">
	import PageHeading from '../components/PageHeading.svelte';
	import AskAnswerForm from '../components/AskAnswerForm.svelte';
	let {
		ask = null,
		sampleMode = false,
		submitAnswer = () => {}
	}: {
		ask?: { title?: string; question?: string; options?: Array<{ label: string; effect?: string }>; confirm?: string | null } | null;
		sampleMode?: boolean;
		submitAnswer?: (payload: { answer: string }) => void;
	} = $props();
</script>
<main class="ny" data-part="HubNeedsYouAnswerPage" data-field="ask" data-sample={sampleMode ? 'true' : undefined}>
	<a id="pg-needs-you" href="/needs-you" data-route="needsYou">Needs you</a>
	<PageHeading title={ask?.title ?? 'Answer'} />
	<div class="ny-card" data-field="sampleMode">
		{#if sampleMode}<p>Sample mode: nothing will be sent.</p>{/if}
		<AskAnswerForm question={ask?.question ?? ''} options={ask?.options ?? []} confirm={ask?.confirm ?? null} />
		<button id="pg-submit-answer" type="button" data-action="submitAnswer" onclick={() => submitAnswer({ answer: 'ok' })}>Submit</button>
	</div>
</main>
<style>.ny { width: 100%; display: flex; flex-direction: column; gap: 16px; }</style>`;

export const PIN_MINIMAL_SAMPLES: Record<string, PinMinimalSampleEntry> = {
	HubPagesShell: {
		files: [{ path: 'packages/reports/src/built/components/HubPagesShell.svelte', content: HUB_PAGES_SHELL_MINIMAL_SAMPLE }]
	},
	ChiefOfStaffWidget: {
		files: [{ path: 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte', content: CHIEF_OF_STAFF_MINIMAL_SAMPLE }]
	},
	NeedsYouAnswer: {
		files: [
			{ path: 'packages/reports/src/built/components/AskAnswerForm.svelte', content: NEEDS_YOU_ANSWER_FORM_SAMPLE },
			{ path: 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte', content: NEEDS_YOU_ANSWER_PAGE_SAMPLE }
		],
		reused: ['packages/reports/src/built/components/PageHeading.svelte']
	}
};
