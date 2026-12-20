<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	export const phoneTitleKey = Symbol('Hub phone toolbar title');
</script>

<script lang="ts">
	import { getContext, type Snippet } from 'svelte';
	import DetailPanel from './DetailPanel.svelte';
	import PartContract from './PartContract.svelte';
	import {
		pageParts,
		consumersOf,
		recommendations,
		type PagePart
	} from '$reports/lib/projects-sessions/hub-home/pageContracts';
	import '$reports/lib/styles/hub-home/page-contracts.css';
	let {
		title,
		composition,
		expanded = $bindable(false),
		summary,
		shell = false,
		embedded = false,
		search = $bindable(''),
		placeholder,
		children
	}: {
		title: string;
		composition?: string;
		expanded?: boolean;
		summary?: string;
		shell?: boolean;
		embedded?: boolean;
		search?: string;
		placeholder?: string;
		children?: Snippet;
	} = $props();
	const inToolbar = getContext<(() => boolean) | undefined>(phoneTitleKey);
	const groups = $derived(composition ? pageParts(composition) : []);
	let selected = $state<PagePart>();
	let ideas = $state(false);
	let origin = $state<HTMLElement>();
	let dialog = $state<HTMLDialogElement>();
	$effect(() => {
		if (dialog && !dialog.open) dialog.showModal();
	});
	function close() {
		dialog?.close();
		selected = undefined;
		ideas = false;
	}
</script>

{#if composition}
	{#if groups.length}
		<hx-details class="page-contracts" bind:open={expanded}>
			<hx-summary>
				<hx-svg
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.7"
					aria-hidden="true"><hx-svg-path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5" /></hx-svg
				>How this page is made
				<hx-span
					>{groups[2].count} components · {groups[0].count} app factories · {groups[1].count} server factories</hx-span
				>
			</hx-summary>
			{#if expanded}
				{#each groups as group}
					<hx-section>
						<hx-h3>{group.title} <hx-span>{group.hint}</hx-span></hx-h3>
						{#each group.sections as section}
							{#if section.title}<hx-p>{section.title}</hx-p>{/if}
							<hx-div class="part-buttons">
								{#each section.parts as part}
									<hx-button
										type="button"
										data-contract={part.id}
										onclick={(event) => {
											origin = event.currentTarget;
											selected = part;
										}}>{part.name}</hx-button
									>
								{/each}
							</hx-div>
						{/each}
					</hx-section>
				{/each}
				<hx-button
					type="button"
					onclick={(event) => {
						origin = event.currentTarget;
						ideas = true;
					}}>See all recommendations</hx-button
				>
			{/if}
		</hx-details>
	{/if}
	{#if selected || ideas}
		<hx-dialog
			class="contract-sheet"
			aria-label={selected?.name ?? 'Recommendations'}
			bind:this={dialog}
			oncancel={close}
		>
			{#if selected}
				<DetailPanel
					title={selected.name}
					subtitle={'Design contract · ' + selected.id}
					kind="part"
					returnFocusTo={origin}
					onClose={close}
				>
					<hx-p>{selected.description}</hx-p>
					<PartContract
						contract={selected.contract}
						factory={selected.id.endsWith('Factory')}
						usedBy={consumersOf(selected.id)}
					/>
				</DetailPanel>
			{:else if ideas}
				<DetailPanel
					title="Recommendations"
					subtitle="Hub design"
					kind="part"
					returnFocusTo={origin}
					onClose={close}
				>
					{#each recommendations as entry, i}
						{#if recommendations[i - 1]?.group !== entry.group}<hx-h2>{entry.group}</hx-h2>{/if}
						<hx-h3>{entry.title}</hx-h3><hx-p>{entry.reason}</hx-p>
					{/each}
				</DetailPanel>
			{/if}
		</hx-dialog>
	{/if}
{:else}
	<hx-header
		class={shell ? 'hs-page-head' : 'head'}
		data-harness-component={embedded ? undefined : 'page-header'}
	>
		{#if shell}
			{#if !embedded || inToolbar?.()}<hx-h1 class="hs-page-title">{title}</hx-h1>{/if}
		{:else if !embedded}
			<hx-div>
				{#if !inToolbar?.()}<hx-h1>{title}</hx-h1>{/if}
				<hx-p class="sub">{summary}</hx-p>
			</hx-div>
		{/if}
		{#if placeholder}<hx-label class="find"
				><hx-svg viewBox="0 0 24 24" aria-hidden="true"
					><hx-svg-circle cx="11" cy="11" r="6.5" /><hx-svg-path d="m16 16 4.2 4.2" /></hx-svg
				><hx-input
					type="search"
					aria-label={placeholder}
					{placeholder}
					autocomplete="off"
					value={search}
					oninput={(e: Event) => (search = (e.currentTarget as HTMLInputElement).value)}
				/></hx-label
			>{/if}
		{@render children?.()}
	</hx-header>
{/if}

<style>
	:global(.hs-content) > .page-contracts:first-child {
		margin-top: var(--hx-space-24);
	}
	:global(.hs-content) > .hs-page-head:first-child {
		padding-top: var(--hx-space-16);
	}
	:global(.hs-content) > .hs-page-head {
		padding: 0;
	}

	/* HomePage hides its greeting below 720px. Keep the shell title for screen readers above it. */
	@media (min-width: 720px) {
		:global(.hs-main:has(.oh-heading)) .hs-page-title {
			position: absolute;
			clip-path: inset(50%);
		}
	}

	/* Keep standalone and delegated page titles visible even in narrow containers. */
	:global(.opus-tasks .head[data-harness-component='page-header'] h1) {
		position: static;
		clip-path: none;
	}
</style>
