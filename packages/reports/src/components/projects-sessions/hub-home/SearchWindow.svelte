<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import { createPanelFocusController } from './DetailPanel';
	import EmptyMessage from './EmptyMessage.svelte';
	import ListRow from './ListRow.svelte';
	import {
		SEARCH_FILTER_OPTIONS,
		formatSearchRowMeta,
		moveActiveResultIndex,
		resolveSearchWindowState
	} from './SearchWindow';
	import type { SearchWindowProps } from './SearchWindow.types';
	import type {
		SearchKindFilter,
		SearchOpenedItem,
		SearchResultItem
	} from '$reports/lib/projects-sessions/hub-home/SearchFactory.types';
	import '$reports/lib/styles/hub-home/search-window.css';

	let props: SearchWindowProps = $props();
	const titleId = $props.id();
	let surfaceEl = $state<HTMLElement>();
	let inputEl = $state<HTMLInputElement>();
	let activeIndex = $state(-1);
	const focus = createPanelFocusController();

	const open = $derived(props.open ?? true);
	const activeKind = $derived<SearchKindFilter>(props.kind ?? 'all');
	const view = $derived(
		resolveSearchWindowState({
			text: props.text,
			kind: activeKind,
			resultsByKind: props.resultsByKind,
			openedLast: props.openedLast,
			loading: props.loading,
			offlineFallback: props.offlineFallback,
			indexBehind: props.indexBehind,
			unavailable: props.unavailable,
			statusMessage: props.statusMessage
		})
	);

	function flatIndexOf(item: SearchResultItem | SearchOpenedItem): number {
		return view.flatItems.findIndex((entry) => entry.kind === item.kind && entry.id === item.id);
	}

	function closeWindow(): void {
		props.onClose?.();
		focus.release(props.returnFocusTo);
	}

	function pickResult(item: SearchResultItem | SearchOpenedItem): void {
		props.onResultOpen?.(item);
		focus.release(props.returnFocusTo);
	}

	function onKeydown(event: KeyboardEvent): void {
		if (!open) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			closeWindow();
			return;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			activeIndex = moveActiveResultIndex(
				activeIndex,
				event.key === 'ArrowDown' ? 1 : -1,
				view.flatItems.length
			);
			return;
		}
		if (event.key === 'Enter' && activeIndex >= 0 && view.flatItems[activeIndex]) {
			event.preventDefault();
			pickResult(view.flatItems[activeIndex]);
		}
	}

	function onInput(event: Event): void {
		const target = event.currentTarget as HTMLInputElement;
		activeIndex = -1;
		props.onTextChange?.(target.value);
	}

	$effect(() => {
		focus.sync(open, inputEl ?? surfaceEl, props.returnFocusTo);
	});

	$effect(() => () => {
		focus.cleanup(props.returnFocusTo);
	});
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
	<hx-div class="hx-search-backdrop" data-harness-component="search-window-backdrop">
		<hx-div
			bind:this={surfaceEl}
			class={`hx-search-window ${props.className ?? ''}`.trim()}
			role="dialog"
			aria-modal="true"
			aria-labelledby={titleId}
			tabindex="-1"
			data-part="SearchWindow"
			data-harness-component="search-window"
			data-search-mode={view.mode}
			data-search-kind={activeKind}
		>
			<hx-header class="hx-search-head">
				<hx-h2 id={titleId} class="hx-search-title">Search everything</hx-h2>
				{#if props.onClose}
					<hx-button
						type="button"
						class="hx-search-close"
						aria-label="Close search"
						onclick={closeWindow}
					>
						<HarnessIcon name="close" size={20} />
					</hx-button>
				{/if}
			</hx-header>

			<hx-form
				class="hx-search-bar"
				role="search"
				aria-label="Search every project"
				onsubmit={(event: SubmitEvent) => event.preventDefault()}
			>
				<hx-input
					bind:this={inputEl}
					type="search"
					class="hx-search-input"
					value={props.text ?? ''}
					placeholder="Search tasks, pages, plans, agents, Vault names…"
					aria-label="Search query"
					autocomplete="off"
					oninput={onInput}
				/>
			</hx-form>

			<hx-div class="hx-search-kinds" role="tablist" aria-label="Filter by kind">
				{#each SEARCH_FILTER_OPTIONS as option (option.id)}
					<hx-button
						type="button"
						role="tab"
						class="hx-search-chip"
						aria-selected={activeKind === option.id}
						data-kind={option.id}
						onclick={() => {
							activeIndex = -1;
							props.onKindPick?.(option.id);
						}}>{option.label}</hx-button
					>
				{/each}
			</hx-div>

			<hx-div class="hx-search-body">
				{#if view.mode === 'unavailable'}
					<EmptyMessage kind="empty" text={view.emptyText} retry={props.onRetry} />
				{:else if view.mode === 'loading'}
					<EmptyMessage kind="loading" text={view.emptyText} />
				{:else if view.mode === 'no-matches' || view.mode === 'empty'}
					<EmptyMessage kind="empty" text={view.emptyText} />
				{:else if view.mode === 'opened-last'}
					<hx-div class="hx-search-group" data-search-group="opened-last">
						<hx-h3 class="hx-search-group-title">Opened last</hx-h3>
						{#each view.flatItems as item (`${item.kind}:${item.id}`)}
							<hx-div
								class="hx-search-row"
								data-active={flatIndexOf(item) === activeIndex ? 'true' : undefined}
							>
								<ListRow
									title={item.title}
									quietLine={formatSearchRowMeta(item)}
									open={() => pickResult(item)}
								/>
							</hx-div>
						{/each}
					</hx-div>
				{:else}
					{#each view.groups as group (group.kind)}
						<hx-div class="hx-search-group" data-search-group={group.kind}>
							<hx-h3 class="hx-search-group-title">{group.label}</hx-h3>
							{#if (group.totalCount ?? 0) > group.items.length}
								<hx-button type="button" class="hx-search-show-all" onclick={() => props.onKindPick?.(group.kind)}>Show all {group.totalCount}</hx-button>
							{/if}
							{#each group.items as item (`${item.kind}:${item.id}`)}
								<hx-div
									class="hx-search-row"
									data-active={flatIndexOf(item) === activeIndex ? 'true' : undefined}
								>
									<ListRow
										title={item.title}
										quietLine={formatSearchRowMeta(item)}
										open={() => pickResult(item)}
									/>
								</hx-div>
							{/each}
						</hx-div>
					{/each}
				{/if}
			</hx-div>

			<hx-p class="hx-search-notice" role="status">{view.quietNotice ?? '↑ ↓ to choose · Enter to open · Esc to close'}</hx-p>
		</hx-div>
	</hx-div>
{/if}
