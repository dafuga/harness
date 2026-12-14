<script lang="ts">
	import type { Ask } from './HubTasksPage.types';
	export let ask: Ask;
	export let locked: boolean;
	export let submitAnswer: (ask: Ask, index: number, event: MouseEvent) => void;
	export let openDrawer: (id: string) => void;
	let selected: number | null = null;
	let selectedAt = 0;
	$: selectedOption = selected === null ? null : ask.options[selected];
	$: longEffect = ask.options.some((o) => o.effect.length > 85);
	$: owner =
		ask.agentName &&
		!/^agent[-_:]|^[a-f0-9-]{12,}$/i.test(ask.agentName) &&
		(ask.agentName !== ask.agentId || ask.agentName.includes(' '))
			? ask.agentName
			: 'Team';
	$: minutes = Math.max(0, Math.floor((Date.now() - Date.parse(ask.since)) / 60000));
	$: age = !Number.isFinite(minutes)
		? 'Time unavailable'
		: minutes < 1
			? 'Just now'
			: minutes < 60
				? minutes + ' min ago'
				: minutes < 1440
					? Math.floor(minutes / 60) + ' h ago'
					: Math.floor(minutes / 1440) + ' d ago';
	$: consequence =
		ask.confirm === 'deploy'
			? 'This starts a deploy.'
			: ask.confirm === 'money'
				? 'This spends money.'
				: 'This affects a secret.';
	function choose(index: number, event: MouseEvent) {
		if (!event.isTrusted || locked) return;
		if (!ask.confirm) return submitAnswer(ask, index, event);
		selectedAt = Date.now();
		selected = index;
	}
	function confirmChoice(event: MouseEvent) {
		const button = event.currentTarget;
		if (
			!event.isTrusted ||
			locked ||
			selected === null ||
			!selectedOption ||
			!(button instanceof HTMLButtonElement)
		)
			return;
		const text = button.closest('.confirm-box')?.querySelector<HTMLElement>('.confirm-text');
		if (
			Date.now() - selectedAt > 60000 ||
			!text?.innerText.includes(selectedOption.label) ||
			!text.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
			!button.getClientRects().length
		) {
			selected = null;
			return;
		}
		const index = selected;
		selected = null;
		submitAnswer(ask, index, event);
	}
</script>

<div class="ask-card-inner" data-part="AskCard" data-id={ask.itemId}>
	<div class="ask-card-body">
		<div class="ask-card-header"><h3 class="ask-card-title">{ask.title}</h3></div>
		<p class="ask-meta"><span>{owner}</span> · <span data-field="createdAt">{age}</span></p>
		<p class="ask-card-preview">{ask.question}</p>
	</div>
	{#if ask.confirm && selectedOption}
		<div class="confirm-box">
			<p class="confirm-text">{consequence} Send “{selectedOption.label}”?</p>
			<p class="confirm-text">{selectedOption.effect}</p>
			<div class="confirm-actions">
				<button
					class="confirm-btn"
					data-action="submitAnswer"
					disabled={locked}
					on:click={confirmChoice}>Confirm</button
				>
				<button class="cancel-btn" on:click={() => (selected = null)}>Cancel</button>
			</div>
		</div>
	{:else}
		<div class="ask-card-action options" class:options-long={longEffect}>
			{#each ask.options as option, index}
				<button
					class="ask-option"
					data-action="selectOption"
					disabled={locked}
					on:click={(event) => choose(index, event)}
				>
					<span class="option-label">{option.label}</span>
					<span class="option-effect">{option.effect}</span>
					<span class="badge-slot"
						>{#if option.recommended}<span class="ask-badge">Recommended</span>{/if}</span
					>
				</button>
			{/each}
		</div>
		{#if !ask.confirm}<button
				class="cancel-btn"
				style="align-self:start"
				disabled={locked}
				on:click={() => openDrawer(ask.itemId)}>Other reply</button
			>{/if}
	{/if}
</div>

<style>
	.ask-card-inner {
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-width: 0;
		font-family: var(--hx-font-family-body);
		color: var(--hx-color-text);
	}
	.ask-card-body {
		min-width: 0;
	}
	.ask-card-header {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 10px;
		margin-bottom: 12px;
	}
	.ask-card-title {
		margin: 0;
		font-size: var(--hx-type-size-base);
		line-height: 1.4;
		font-weight: var(--hx-style-weight-semibold);
		overflow-wrap: anywhere;
		min-width: 0;
	}
	.ask-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin: 0 0 12px;
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-muted);
		overflow-wrap: anywhere;
	}
	.ask-card-preview {
		margin: 0;
		font-size: var(--hx-type-size-base);
		line-height: 1.5;
		color: var(--hx-color-text-supporting);
		overflow-wrap: anywhere;
		min-width: 0;
		white-space: normal;
	}
	.ask-card-action.options {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
		gap: 12px;
		align-items: stretch;
	}
	.ask-card-action.options-long {
		grid-template-columns: 1fr;
	}
	.ask-card-inner button.ask-option {
		appearance: none;
		min-height: 44px;
		padding: 10px 14px;
		border-radius: var(--hx-radius-large);
		border: 1px solid var(--hx-color-primary-line);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		font: inherit;
		text-align: left;
		display: flex;
		flex-direction: column;
		gap: 4px;
		align-items: stretch;
		min-width: 0;
		height: 100%;
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	.ask-card-inner button.ask-option .option-effect {
		overflow-wrap: anywhere;
		font-size: var(--hx-type-size-base);
		font-weight: 400;
		line-height: 1.45;
		color: var(--hx-color-text);
	}
	.ask-card-inner button.ask-option:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.option-label {
		overflow-wrap: anywhere;
		font-weight: var(--hx-style-weight-semibold);
		font-size: var(--hx-type-size-base);
	}
	.badge-slot {
		min-height: 22px;
		display: flex;
		align-items: flex-end;
		margin-top: auto;
	}
	.ask-badge {
		display: inline-flex;
		align-items: center;
		padding: 2px 9px;
		border-radius: var(--hx-radius-pill);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1.4;
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		border: 1px solid var(--hx-color-primary-line);
	}
	.confirm-box {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.confirm-text {
		margin: 0;
		font-size: var(--hx-type-size-base);
		line-height: 1.5;
		color: var(--hx-color-text);
		overflow-wrap: anywhere;
	}
	.confirm-actions {
		display: flex;
		gap: 12px;
		flex-wrap: wrap;
		align-items: center;
	}
	.ask-card-inner button.confirm-btn {
		appearance: none;
		min-height: 44px;
		padding: 10px 18px;
		border-radius: var(--hx-radius-control);
		border: 1px solid var(--hx-color-primary-gold-line);
		background: var(--hx-color-primary-gold);
		color: var(--hx-color-primary-gold-ink);
		font: inherit;
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.ask-card-inner button.confirm-btn:hover {
		background: var(--hx-color-primary-gold-hover);
	}
	.ask-card-inner button.confirm-btn:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.ask-card-inner button.cancel-btn {
		appearance: none;
		min-height: 44px;
		padding: 10px 14px;
		border-radius: var(--hx-radius-control);
		border: 1px solid transparent;
		background: transparent;
		color: var(--hx-color-text-muted);
		font: inherit;
		cursor: pointer;
	}
	.ask-card-inner button:focus-visible {
		outline: 2px solid var(--hx-color-primary);
		outline-offset: 2px;
	}
	@media (max-width: 640px) {
		.ask-card-action.options {
			grid-template-columns: 1fr;
		}
		.confirm-actions {
			flex-direction: column;
			align-items: stretch;
		}
		.ask-card-inner button.confirm-btn,
		.ask-card-inner button.cancel-btn {
			width: 100%;
		}
	}
</style>
