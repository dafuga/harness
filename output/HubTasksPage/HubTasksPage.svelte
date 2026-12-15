<script lang="ts">
	import { tick } from 'svelte';
	import AskCard from './AskCard.svelte';
	import TaskDraftCard from '../TaskDraftCard/TaskDraftCard.svelte';
	import TaskPictureCard from '../TaskPictureCard/TaskPictureCard.svelte';
	import type { Ask, Column, TasksLive } from './HubTasksPage.types';
	import { labels, notice, order, pageFor } from './HubTasksPage';

	export let live: TasksLive;
	export let questionId: string | null = null;
	let addressed: string | null = null;
	let board: HTMLElement;
	let toast = '';
	let lastTap: { x: number; y: number; at: number } | null = null;
	let active: Column = 'needs-you';
	let selected: string | undefined;
	let reply = '';
	let openedQuestion = '';
	let detail: TasksLive['current'];
	let sequence = 0;
	$: page = pageFor(live);
	$: if (typeof window !== 'undefined') initialize(live, page);
	function initialize(session: TasksLive, target: ReturnType<typeof pageFor>) {
		close();
		active = 'needs-you';
		if (!session.board) void target.read();
	}
	$: columns = $page.columns;
	$: tasks = columns.flatMap((c) => c.cards);
	$: task = tasks.find((t) => t.id === selected);
	$: ask = selected ? $page.asks.get(selected) : undefined;
	$: hasQuestions = columns.some(
		(c) => c.column === 'needs-you' && (c.cards.length || c.offset < c.total)
	);
	$: lanes = order.filter((key) => key !== 'needs-you' || hasQuestions);
	$: if (!hasQuestions && $page.data && active === 'needs-you') active = 'todo';
	$: if (!questionId) addressed = null;
	$: if (
		questionId &&
		questionId !== addressed &&
		$page.data &&
		!$page.refreshing &&
		!$page.loading.size
	) {
		if ($page.asks.has(questionId)) {
			addressed = questionId;
			active = 'needs-you';
			void reveal(questionId);
		} else {
			const lane = columns.find((c) => c.column === 'needs-you');
			if (lane && lane.offset < lane.total && !$page.data.loadError) void page.read('needs-you');
			else {
				addressed = questionId;
				toast = 'This question is no longer open.';
			}
		}
	}
	$: if (selected && (!task || (JSON.stringify(ask) ?? '') !== openedQuestion)) close();
	$: locked = $page.refreshing || !!$page.data?.stale || !!$page.data?.loadError;
	$: message = notice($page.data?.state);

	async function reveal(id: string) {
		await tick();
		const card = board?.querySelector<HTMLElement>('[data-id="' + CSS.escape(id) + '"]');
		card?.scrollIntoView({ block: 'center' });
		card?.querySelector('button')?.focus({ preventScroll: true });
	}
	function guardClicks(node: HTMLElement) {
		node.addEventListener('click', guard, true);
		return {destroy: () => node.removeEventListener('click', guard, true)};
	}
	function guard(event: MouseEvent) {
		if (!event.isTrusted || !event.detail || !lastTap || Date.now() - lastTap.at >= 400) return;
		if (Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 24) {
			event.preventDefault();
			event.stopImmediatePropagation();
		}
	}
	async function answer(q: Ask, choice: number | string, event: MouseEvent) {
		if (!event.isTrusted || !event.eventPhase || locked || !page.valid(q)) return;
		if (event.detail) lastTap = { x: event.clientX, y: event.clientY, at: Date.now() };
		const row = [...$page.asks.keys()].indexOf(q.itemId);
		const current = page;
		const pending = current.answerNow(q, choice, event);
		if (selected === q.itemId) close();
		await tick();
		if (page !== current) return;
		const cards = board.querySelectorAll<HTMLElement>('[data-part="AskCard"]');
		const next = cards[row] ?? cards[row - 1];
		(next?.querySelector('button') ?? board.querySelector('h1'))?.focus({ preventScroll: true });
		const result = await pending;
		if (page !== current) return;
		toast =
			result === 'sent'
				? 'Sent: ' + (typeof choice === 'string' ? 'Reply' : q.options[choice].label)
				: result === 'refused'
					? 'Not sent. The question may have changed. Check it and try again.'
					: 'Delivery not confirmed. Check before retrying the same answer.';
	}
	function close() {
failure='';
		sequence++;
		selected = undefined;
		detail = undefined;
		reply = '';
	}
	async function openDrawer(id: string) {
		if (!tasks.some((t) => t.id === id)) return;
		close();
		selected = id;
		openedQuestion = JSON.stringify($page.asks.get(id)) ?? '';
		const request = sequence;
		const session = live;
		await session.detail(id);
		if (request === sequence && session === live) detail = session.current;
	}
	function modal(node: HTMLDialogElement) {
		node.showModal();
		node.querySelector('textarea')?.focus();
		return { destroy: () => node.close() };
	}
	function plain(text: string) {
		return text
			.replace(/^Reply to Hub message [^:]+:\s*/i, '')
			.replace(/^Hub message [^:]+:\s*/i, '');
	}
	import { onDestroy } from 'svelte';
	let completing = false;
	let undoId: string | null = null;
	let failure = '';
	let undoTimer: ReturnType<typeof setTimeout> | undefined;

	let completeSeq = 0;
	function clearUndoTimer() {
		if (undoTimer !== undefined) {
			clearTimeout(undoTimer);
			undoTimer = undefined;
		}
	}
	function hideUndo() {
		clearUndoTimer();
		undoId = null;
	}

	function dismissToast() {
		hideUndo();
		toast = '';
	}
	onDestroy(() => {
		completeSeq++;
		hideUndo();
	});
	async function completeTask(id: string, action: 'done' | 'undo' = 'done') {
		if (completing || !live.complete || (action === 'done' && !live.canComplete?.(id))) return;
		const session = live;
		const token = ++completeSeq;
		completing = true;
		dismissToast();
		failure = '';
		const result = await live
			.complete(id, action)
			.catch(() => ({ status: 'uncertain' as const, open: 0 }));
		if (token !== completeSeq || session !== live) return;
		completing = false;
		if (result.status === 'closed') {
			close();
			undoId = id;
			const count = result.open ?? 0;
			toast = count
				? 'Closed. ' + count + ' subtask' + (count === 1 ? '' : 's') + ' still open.'
				: 'Closed.';
			undoTimer = setTimeout(dismissToast, 10000);
		} else if (result.status === 'reopened') {
			toast = 'Reopened.';
		} else {
			const message =
				result.status === 'refused'
					? 'Change refused. Refresh and check this task.'
					: 'Change not confirmed. Check before retrying.';
			if (selected === id) failure = message;
			else toast = message;
			return;
		}
		void page.read();
	}
</script>

<main aria-label="Tasks" bind:this={board} use:guardClicks>
	<h1 tabindex="-1">Tasks</h1>
	{#if toast}<aside class="toast" role="status">
			<span>{toast}</span>{#if undoId}<button disabled={completing} on:click={()=>undoId && completeTask(undoId,'undo')}>Undo</button>{/if}<button on:click={dismissToast}>Dismiss</button></aside>{/if}
{#if message}
		<aside role="status">
			<span
				>{#if $page.data?.stale}Showing older tasks from {$page.data.readAt}.
				{/if}{message}</span
			>
			<button disabled={$page.refreshing} on:click={() => page.read()}>Try again</button>
		</aside>
	{/if}
	{#if !$page.data}
		<p role="status">Loading tasks…</p>
	{:else if columns.length}
		<div class="tabs" role="group" aria-label="Task columns">
			{#each lanes as key (key)}
				<button aria-pressed={active === key} on:click={() => (active = key)}
					>{labels[key]} <span>{columns.find((c) => c.column === key)?.total ?? '—'}</span></button
				>
			{/each}
		</div>
		<div class="lanes">
			{#each lanes as key (key)}
				{@const lane = columns.find((c) => c.column === key)}
				<section class:active={active === key} data-column={key} aria-label={labels[key]}>
					<h2>{labels[key]} <span>{lane?.total ?? '—'}</span></h2>
					{#if !lane}<p>Unavailable</p>
					{:else}
						{#each lane.cards as card (card.id)}
							{@const question = $page.asks.get(card.id)}
							<article class:ask-card={!!question}>
								{#if card.draftRecipient && !card.held && !locked}
									<TaskDraftCard recipient={card.draftRecipient} />
								{/if}
								{#if card.pictures && !card.held && !$page.refreshing && !$page.data?.stale && !$page.data?.loadError}
									{#key card.pictures}
										<TaskPictureCard pictures={card.pictures} title={plain(card.title)} />
									{/key}
								{/if}
								{#if question}
									{#key JSON.stringify(question)}
										<AskCard ask={question} {locked} submitAnswer={answer} {openDrawer} />
									{/key}
									{#if $page.reviews.get(card.id)?.phase === 'refused'}
										<p role="alert">Not sent. Refresh to check whether the question has changed.</p>
										<button on:click={() => page.read()}>Refresh</button>
									{:else if $page.reviews.get(card.id)?.phase === 'unconfirmed'}
										<p role="alert">Delivery could not be confirmed. Check before retrying.</p>
									{/if}
								{:else}
									<small>{card.project}</small>
									<button class="title" on:click={() => openDrawer(card.id)}
										>{plain(card.title)}</button
									>
									{#if card.now}<p class="summary">{plain(card.now)}</p>{/if}
									{#if card.owner}<small>{card.owner}</small>{/if}
								{/if}
							</article>
						{:else}<p>{lane.total === 0 ? 'No tasks' : 'No tasks on this page'}</p>
						{/each}
						{#if lane.offset < lane.total}
							<button
								disabled={$page.loading.has(key) || $page.refreshing}
								on:click={() => page.read(key)}
								>{$page.loading.has(key) ? 'Loading…' : 'More'}</button
							>
						{/if}
					{/if}
				</section>
			{/each}
		</div>
	{/if}
	{#if task}
		<dialog use:modal aria-labelledby="task-title" on:cancel|preventDefault={()=>{if(!completing)close()}}>
			<header><small>{task.project}</small><button disabled={completing} on:click={close}>Close</button></header>
			<h2 id="task-title">{plain(task.title)}</h2>
			{#if ask && !ask.confirm}
				<p>{ask.question}</p>
				<label
					>Other reply<textarea rows="6" maxlength="2000" disabled={locked} bind:value={reply}
					></textarea></label
				>
				<button
					class="primary"
					disabled={locked || !reply.trim()}
					on:click={(event) => ask && answer(ask, reply.trim(), event)}>Send reply</button
				>
			{/if}
			{#if !detail}<p role="status">Loading details…</p>
			{:else if detail.loadError}<p>
					{detail.stale ? 'Showing older details. ' : ''}{notice(detail.state)}
				</p>
			{:else if detail.card?.id === task.id}
				{#if detail.draft && !task.held && !detail.card.held && !detail.stale && !locked}
					{#key detail.draft}
						<TaskDraftCard recipient={detail.draft.recipient} body={detail.draft.body} />
					{/key}
				{/if}
				{#if failure}<p role="alert">{failure}</p>{:else}{#if detail?.card?.id === task.id && live.canComplete?.(task.id)}
				<button class="primary" disabled={completing} on:click={() => completeTask(task.id)}>{completing ? 'Closing…' : 'Done'}</button>
			{/if}{/if}
{#if detail.card.now}<p>{plain(detail.card.now)}</p>{/if}
				{#each detail.notes as note}<p>{plain(note.text)}</p>{/each}
			{:else}<p>Details unavailable.</p>{/if}
		</dialog>
	{/if}
</main>

<style>
	main {
		--ink: var(--hx-color-text);
		--muted: var(--hx-color-text-muted);
		--line: var(--hx-color-border);
		--gold: var(--hx-color-primary);
		--paper: var(--hx-color-surface-card);
		color: var(--ink);
		padding: var(--hx-space-6, 24px) var(--hx-space-6, 24px) 96px;
		font: 15px/1.45 var(--hx-font-family-body);
		overflow-wrap: anywhere;
		container-type: inline-size;
	}
	*,
	*::after {
		box-sizing: border-box;
	}
	.lanes,
	.tabs {
		display: grid;
		gap: 12px;
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
	.tabs {
		display: none;
	}
	section,
	article {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}
	section {
		--accent: var(--gold);
	}
	[data-column='blocked'] {
		--accent: var(--hx-color-error);
	}
	[data-column='progress'] {
		--accent: var(--hx-color-info);
	}
	[data-column='todo'] {
		--accent: var(--hx-color-text-muted);
	}
	[data-column='done'] {
		--accent: var(--hx-color-success);
	}
	h2,
	p {
		margin: 0;
	}
	h2 {
		font-size: 17px;
		letter-spacing: -0.02em;
	}
	section h2 {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 4px;
	}
	section h2::before {
		content: '';
		background: var(--accent);
		width: 10px;
		height: 10px;
		border-radius: 50%;
		flex: none;
	}
	h2 span,
	.tabs span {
		color: var(--muted);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	h2 span {
		margin-left: auto;
		border-radius: 16px;
		padding: 2px 8px;
		background: var(--hx-color-surface-raised);
	}
	article,
	aside {
		padding: 16px;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--paper);
	}
	article {
		gap: 8px;
		box-shadow: 0 2px 4px var(--hx-color-shadow);
	}
	h1 {
		margin: 0 0 20px;
		font-size: 28px;
	}
	[data-column='needs-you'] {
		grid-column: 1 / -1;
		margin-bottom: 16px;
	}
	.ask-card {
		padding: 20px;
	}
	.toast {
		position: fixed;
		bottom: 96px;
		left: 50%;
		transform: translateX(-50%);
		z-index: 20;
		max-width: 90vw;
		width: max-content;
	}

	aside {
		background:
			linear-gradient(140deg, var(--hx-color-primary-soft), transparent 70%), var(--paper);
		border-color: var(--hx-color-primary-line);
	}
	small,
	section > p,
	.summary {
		color: var(--muted);
		font-size: 13px;
	}
	.summary {
		display: -webkit-box;
		line-clamp: 2;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	button,
	textarea {
		min-height: 44px;
		font: inherit;
		color: inherit;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: var(--paper);
		padding: 8px;
		min-width: 0;
	}
	button {
		cursor: pointer;
		font-size: 14px;
		font-weight: 600;
		transition: background 0.15s;
	}
	button:hover:not(:disabled) {
		background: var(--hx-color-primary-soft);
	}
	button:focus-visible,
	textarea:focus-visible {
		outline: 3px solid var(--hx-color-info);
		outline-offset: 2px;
	}
	button:disabled {
		opacity: 0.6;
		cursor: default;
	}
	main article button.title {
		color: var(--hx-color-text);
		white-space: normal;
		overflow-wrap: anywhere;
		-webkit-text-fill-color: currentColor;
		border: none;
		background: transparent;
		text-align: left;
		padding: 0;
		font-size: 16px;
		line-height: 1.3;
		letter-spacing: -0.01em;
	}
	.primary,
	[aria-pressed='true'] {
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		border-color: var(--hx-color-primary-line);
	}
	header,
	aside {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 16px;
	}
	aside button {
		flex: none;
	}
	dialog {
		margin: 0 0 0 auto;
		border: 0;
		width: min(460px, 100%);
		max-width: 100%;
		max-height: 100dvh;
		height: 100dvh;
		padding: 24px;
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
		background: var(--paper);
	}
	dialog::backdrop {
		background: var(--hx-color-shadow);
	}
	dialog h2 {
		font-size: 22px;
	}
	dialog > p,
	label {
		margin-block: 16px;
	}
	label {
		display: block;
	}
	textarea {
		display: block;
		resize: vertical;
		width: 100%;
		margin-top: 8px;
	}
	@container (max-width:860px) {
		.lanes {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			row-gap: 24px;
		}
	}
	@container (max-width:600px) {
		.tabs {
			display: grid;
			grid-template-columns: repeat(6, minmax(0, 1fr));
			gap: 8px;
			padding: 4px 0 16px;
		}
		.tabs button {
			grid-column: span 2;
			padding: 8px 4px;
			font-size: 13px;
		}
		.tabs button:nth-child(n + 4) {
			grid-column: span 3;
		}
		.lanes {
			grid-template-columns: minmax(0, 1fr);
		}
		section:not(.active),
		section h2 {
			display: none;
		}
	}
	@media (max-width: 640px) {
		dialog {
			margin: auto 0 0;
			width: 100%;
			height: auto;
			max-height: 85dvh;
			border-radius: 16px 16px 0 0;
		}
		.ask-card {
			padding: 14px;
		}
		main,
		dialog {
			padding: 16px;
		}
		main {
			padding-bottom: 96px;
		}
	}
</style>
