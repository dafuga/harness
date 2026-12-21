<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { getContext, type Snippet } from 'svelte';
	import DetailPanel from './DetailPanel.svelte';
	import PageCompositionBody from './PageCompositionBody.svelte';
	import PartContract from './PartContract.svelte';
	import PartDetailTabs from './PartDetailTabs.svelte';
	import SpotPicker from './SpotPicker.svelte';
	import type { ProjectCommitBuildContext } from './partCommitBuild.types';
	import {
		projectComposition,
		type ProjectComposition,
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
		commitBuild,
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
		commitBuild?: ProjectCommitBuildContext;
		summary?: string;
		shell?: boolean;
		embedded?: boolean;
		search?: string;
		placeholder?: string;
		children?: Snippet;
	} = $props();

	const project = getContext<ProjectComposition | undefined>(projectComposition);
	const route = $derived(composition === 'projects' && project?.platforms ? 'platforms' : composition);
	const groups = $derived(route ? pageParts(route) : []);
	const pageId = $derived.by(() => {
		if (!route) return '';
		const key = route === 'scheduled' ? 'reminders' : route;
		const name = key.charAt(0).toUpperCase() + key.slice(1);
		return name === 'Sign-in' ? 'SignInPage' : `${name}Page`;
	});
	let selected = $state<PagePart>();
	let selectedTab = $state<'overview' | 'history'>('overview');
	let ideas = $state(false);
	let origin = $state<HTMLElement>();
	let contractBody = $state<HTMLElement>();
	let dialog = $state<HTMLDialogElement>();
	const selectedMeta = $derived(selected ? commitBuild?.parts?.[selected.id] : undefined);
	$effect(() => {
		if (dialog && !dialog.open) dialog.showModal();
	});
	function close() {
		dialog?.close();
		selected = undefined;
		selectedTab = 'overview';
		ideas = false;
	}
</script>

{#if composition}
	{#if groups.length}
		<hx-details class="page-contracts" data-design-only="true" bind:open={expanded}>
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
				<PageCompositionBody
					{pageId}
					{groups}
					{commitBuild}
					onSelectPart={(part, trigger, openHistory) => {
						origin = trigger;
						selected = part;
						selectedTab = openHistory ? 'history' : 'overview';
					}}
					onOpenRecommendations={(trigger) => {
						origin = trigger;
						ideas = true;
					}}
				/>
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
					<hx-div bind:this={contractBody}>
						<PartDetailTabs
							partId={selected.id}
							partLabel={selected.name}
							commit={selectedMeta?.commit}
							build={selectedMeta?.build}
							history={selectedMeta?.history}
							historyCount={selectedMeta?.historyCount}
							initialTab={selectedTab}
							loadPartHistory={commitBuild?.loadPartHistory}
							loadPartDiff={commitBuild?.loadPartDiff}
							onOpenCompare={commitBuild?.onOpenCompare}
							onOpenPr={commitBuild?.onOpenPr}
							onOpenNearestMain={commitBuild?.onOpenNearestMain}
						>
							{#snippet overview()}
								<hx-p>{selected?.description}</hx-p>
								{#if selected}
									<PartContract
										contract={selected.contract}
										factory={selected.id.endsWith('Factory')}
										usedBy={consumersOf(selected.id)}
									/>
								{/if}
							{/snippet}
						</PartDetailTabs>
					</hx-div>
					{#snippet footer()}{#if selected}{#key selected.id}<SpotPicker
									projectId="harness"
									partId={selected.id}
									body={contractBody}
								/>{/key}{/if}{/snippet}
				</DetailPanel>
			{:else if ideas}
				<DetailPanel title="Recommendations" subtitle="Hub design" kind="part" returnFocusTo={origin} onClose={close}>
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
		data-part="PageHeader"
		data-harness-component={embedded ? undefined : 'page-header'}
	>
		{#if !embedded}
			{#if shell}<hx-h1 class="hs-page-title">{title}</hx-h1>{:else}<hx-div
					><hx-h1>{title}</hx-h1><hx-p class="sub">{summary}</hx-p></hx-div
				>{/if}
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
