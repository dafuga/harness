<script lang="ts">
	import { fade } from 'svelte/transition';
	import type { Component } from 'svelte';
	import type { Ask, BoardProps, Column, Review, TasksLive } from './HubTasksPage.types';
	import { labels, notice, order, pageFor } from './HubTasksPage';

	export let live: TasksLive;
	export let TasksBoard: Component<BoardProps> | undefined = undefined;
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
	$: review = ask && current(ask, $page.reviews);
	$: if (selected && (!task || (JSON.stringify(ask) ?? '') !== openedQuestion)) close();
	$: locked = $page.refreshing || !!$page.data?.stale || !!$page.data?.loadError;
	$: message = notice($page.data?.state);

	function current(question: Ask, reviews: Map<string, Review>) {
		const entry = reviews.get(question.itemId);
		return entry && JSON.stringify(entry.ask) === JSON.stringify(question) ? entry : undefined;
	}
	function close() {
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
	function submitAnswer(id: string, index: number) {
		const question = $page.asks.get(id);
		if (!question || locked) return;
		if (selected !== id) void openDrawer(id);
		void page.stage(question, index);
	}
	function modal(node: HTMLDialogElement) {
		node.showModal();
		return { destroy: () => node.close() };
	}
	function answerText(r: Review) {
		return typeof r.choice === 'number' ? r.ask.options[r.choice].label : r.choice;
	}
	function pending(r: Review | undefined) {
		if (r?.phase !== 'pending') return null;
		const text = answerText(r);
		return {
			itemId: r.ask.itemId,
			label: text,
			text,
			option: typeof r.choice === 'number' ? r.choice + 1 : undefined
		};
	}
	function undo(id: string) {
		const q = $page.asks.get(id);
		if (q) page.cancel(q);
	}
	function dismiss() {
		if (ask) undo(ask.itemId);
		close();
	}
	$: boardProps = {
		columns,
		tasks,
		asks: [...$page.asks.values()],
		loading: !$page.data,
		loadError: $page.data?.loadError ?? null,
		unreadable: $page.data?.unreadable ?? 0,
		sampleMode: false,
		cardPhases: Object.fromEntries(
			[...$page.reviews]
				.filter(([id]) => $page.asks.has(id) && current($page.asks.get(id)!, $page.reviews))
				.map(([id, r]) => [id, r.phase])
		),
		pendingAnswer: pending(review),
		showMore: page.read,
		selectTab: (key: Column) => (active = key),
		onRetry: () => page.read(),
		openDrawer,
		submitAnswer,
		closeDrawer: dismiss,
		drawerKeydown: (event: KeyboardEvent) => {
			if (event.key === 'Escape') dismiss();
		},
		undo
	} satisfies BoardProps;
</script>

<main aria-label="Tasks">
	{#if message}
		<aside role="status">
			<span
				>{#if $page.data?.stale}Showing older tasks from {$page.data.readAt}.
				{/if}{message}</span
			>
			<button disabled={$page.refreshing} on:click={() => page.read()}>Try again</button>
		</aside>
	{/if}
	{#if TasksBoard}
		<svelte:component this={TasksBoard} {...boardProps} />
	{:else if !$page.data}
		<p role="status">Loading tasks…</p>
	{:else if columns.length}
		<div class="tabs" role="group" aria-label="Task columns">
			{#each order as key}
				<button aria-pressed={active === key} on:click={() => (active = key)}
					>{labels[key]} <span>{columns.find((c) => c.column === key)?.total ?? '—'}</span></button
				>
			{/each}
		</div>
		<div class="lanes">
			{#each order as key}
				{@const lane = columns.find((c) => c.column === key)}
				<section class:active={active === key} data-column={key} aria-label={labels[key]}>
					<h2>{labels[key]} <span>{lane?.total ?? '—'}</span></h2>
					{#if !lane}<p>Unavailable</p>
					{:else}
						{#each lane.cards as card (card.id)}
							{@const question = $page.asks.get(card.id)}
							{@const entry = question && current(question, $page.reviews)}
							<article
								out:fade={{ duration: $page.reviews.get(card.id)?.phase === 'sent' ? 180 : 0 }}
							>
								<small>{card.project}</small>
								<button class="title" on:click={() => openDrawer(card.id)}>{card.title}</button>
								{#if question}
									<p>{question.question}</p>
									{#if entry}
										<button on:click={() => openDrawer(card.id)}
											>{entry.phase === 'pending'
												? 'Review answer'
												: entry.phase === 'sending'
													? 'Sending…'
													: entry.phase === 'refused'
														? 'Refused · Review'
														: 'Unconfirmed · Review'}</button
										>
									{:else}
										<div class="choices">
											{#each question.options.slice(0, 2) as option, index}
												<button
													disabled={locked}
													on:click={() => submitAnswer(card.id, index)}
													title={option.label}
												>
													<strong>{option.label}</strong>{#if option.recommended}<em>Recommended</em
														>{/if}
												</button>
											{/each}
										</div>
										<button class="link" on:click={() => openDrawer(card.id)}
											>{question.confirm ? 'View options' : 'Other reply'}</button
										>
									{/if}
								{:else}
									{#if card.now}<p class="summary">{card.now}</p>{/if}
									<small>{card.rest ?? card.status}{card.owner ? ' · ' + card.owner : ''}</small>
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
		<dialog use:modal aria-labelledby="task-title" on:cancel|preventDefault={dismiss}>
			<header><small>{task.project}</small><button on:click={dismiss}>Close</button></header>
			<h2 id="task-title">{task.title}</h2>
			{#if ask}
				<p>{ask.question}</p>
				{#if review}
					<div class="review" aria-live="polite">
						<b>{answerText(review)}</b>
						{#if typeof review.choice === 'number'}<p>{ask.options[review.choice].effect}</p>{/if}
						{#if review.phase === 'pending'}
							<p>
								{ask.confirm ? 'Confirm this ' + ask.confirm + ' decision?' : 'Send this answer?'}
							</p>
							<div class="choices">
								<button class="primary" disabled={locked} on:click={(event) => { if (event.isTrusted && event.currentTarget.closest("dialog")?.open && event.currentTarget.getClientRects().length) void page.confirm(ask!); }}
									>Confirm</button
								>
								<button on:click={() => page.cancel(ask!)}>Cancel</button>
							</div>
						{:else if review.phase === 'sending'}Sending…
						{:else if review.phase === 'refused' || review.phase === 'unconfirmed'}
							<p>
								{review.phase === 'refused'
									? 'Refused. The answer was not accepted.'
									: 'Unconfirmed. Delivery could not be verified.'}
							</p>
							<button disabled={locked} on:click={() => page.retry(ask!)}>Retry</button>
						{/if}
					</div>
				{:else}
					<div class="choices">
						{#each ask.options as option, index}
							<button disabled={locked} on:click={() => submitAnswer(ask!.itemId, index)}
								><b>{option.label}</b>
								{#if option.recommended}<em>Recommended</em>{/if}<span>{option.effect}</span
								></button
							>
						{/each}
					</div>
					{#if !ask.confirm}
						<label
							>Other reply<textarea rows="4" maxlength="2000" disabled={locked} bind:value={reply}
							></textarea></label
						>
						<button disabled={locked || !reply.trim()} on:click={() => page.stage(ask!, reply)}
							>Review answer</button
						>
					{/if}
				{/if}
			{/if}
			{#if !detail}<p role="status">Loading details…</p>
			{:else if detail.loadError}<p>
					{detail.stale ? 'Showing older details. ' : ''}{notice(detail.state)}
				</p>
			{:else if detail.card?.id === task.id}
				{#if detail.card.now}<p>{detail.card.now}</p>{/if}
				{#each detail.notes as note}<p>{note.text}</p>{/each}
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
		font:
			15px/1.45 -apple-system,
			BlinkMacSystemFont,
			system-ui,
			sans-serif;
		overflow-wrap: anywhere;
		container-type: inline-size;
	}
	*,
	*::after {
		box-sizing: border-box;
	}
	.lanes,
	.choices,
	.tabs {
		display: grid;
		gap: 12px;
		grid-template-columns: repeat(5, minmax(0, 1fr));
	}
	.tabs {
		display: none;
	}
	section,
	article,
	.review {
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
	aside,
	.review {
		padding: 16px;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--paper);
	}
	article {
		gap: 8px;
		box-shadow: 0 2px 4px var(--hx-color-shadow);
	}
	[data-column='needs-you'] article,
	.review,
	aside {
		background: linear-gradient(140deg, var(--hx-color-primary-soft), transparent 70%), var(--paper);
		border-color: var(--hx-color-primary-line);
	}
	small,
	section > p,
	.summary,
	dialog button span {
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
	.title,
	.link {
		border: none;
		background: transparent;
		text-align: left;
		padding: 0;
	}
	.title {
		font-size: 16px;
		line-height: 1.3;
		letter-spacing: -0.01em;
	}
	.link {
		text-align: center;
		color: var(--hx-color-primary-ink);
	}
	.choices {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 104px), 1fr));
		gap: 8px;
	}
	.choices button {
		display: grid;
		align-content: center;
		justify-items: center;
		gap: 4px;
	}
	strong {
		max-width: 100%;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	em {
		font: 600 11px/1.4 system-ui;
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		border-radius: 6px;
		padding: 2px 4px;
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
		color: inherit;
		background: var(--paper);
	}
	dialog::backdrop {
		background: var(--hx-color-shadow);
	}
	dialog h2 {
		font-size: 22px;
	}
	dialog > p,
	dialog > .choices,
	dialog > .review,
	label {
		margin-block: 16px;
	}
	label {
		display: block;
	}
	dialog > .choices {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	textarea {
		display: block;
		resize: vertical;
		width: 100%;
		margin-top: 8px;
	}
	@container (max-width:1120px) {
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
		main,
		dialog {
			padding: 16px;
		}
		main {
			padding-bottom: 96px;
		}
	}
</style>
