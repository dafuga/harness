<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import DataTable from '../../shared-primitives/DataTable.svelte';
	import BuildBadge from './BuildBadge.svelte';
	import CommitBadge from './CommitBadge.svelte';
	import type { PartCommitBuildData } from './partCommitBuild.types';
	import { kinds, enabled } from '$reports/lib/projects-sessions/hub-home/platformsView';
	import type {
		Platform,
		Placement,
		Kind
	} from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
	let {
		platforms,
		rows,
		platformStatus,
		choose
	}: {
		platforms: Platform[];
		rows: Placement[];
		platformStatus?: Readonly<Record<string, PartCommitBuildData>>;
		choose: (id: string, kind: Kind) => void;
	} = $props();
	const active = $derived(platforms.filter(enabled));
	const hasCommit = $derived(active.some((p) => Boolean(platformStatus?.[p.id]?.commit)));
	const hasBuild = $derived(active.some((p) => Boolean(platformStatus?.[p.id]?.build)));
</script>

<hx-section class="pf-box" data-part="PlatformMatrix">
	<hx-h2>What runs where</hx-h2>
	<hx-p
		>{`Platforms with a screen share the same pages and components.${rows.some((r) => r.kind === 'Adapters') ? ' Adapters are written for one platform.' : ''}`}</hx-p
	>
	<DataTable label="What runs where" className="pf-matrix">
		{#snippet header()}<hx-tr
				><hx-th scope="col">Kind</hx-th>{#each active as p}<hx-th scope="col">{p.name}</hx-th
					>{/each}</hx-tr
			>{/snippet}

		{#each kinds as kind}
			{@const group = rows.filter((r) => r.kind === kind)}
			{#if group.length}
				<hx-tr
					><hx-th scope="row">{kind}</hx-th>
					{#each active as p}
						{@const n = group.filter((r) => r.on.includes(p.id)).length}
						<hx-td class:on={kind === 'Adapters' && n > 0}
							>{#if n}<hx-button
									type="button"
									aria-label={n + ' ' + kind.toLowerCase() + ' on ' + p.name}
									onclick={() => choose(p.id, kind)}>{n}</hx-button
								>{:else}–{/if}</hx-td
						>
					{/each}</hx-tr
				>
			{/if}
		{/each}
		{#if hasCommit}
			<hx-tr>
				<hx-th scope="row">Commit</hx-th>
				{#each active as p}
					{@const meta = platformStatus?.[p.id]?.commit}
					<hx-td>
						{#if meta}<CommitBadge
								commit={meta.commit}
								stateInfo={meta.stateInfo}
								variant="compact"
							/>
						{:else}–{/if}
					</hx-td>
				{/each}
			</hx-tr>
		{/if}
		{#if hasBuild}
			<hx-tr>
				<hx-th scope="row">Build</hx-th>
				{#each active as p}
					{@const meta = platformStatus?.[p.id]?.build}
					<hx-td>
						{#if meta}<BuildBadge data={meta} variant="pill" />
						{:else}–{/if}
					</hx-td>
				{/each}
			</hx-tr>
		{/if}
	</DataTable>
</hx-section>

<style>
	.pf-box :global(.pf-matrix table) {
		width: 100%;
		min-width: 560px;
		border-collapse: collapse;
		font-size: var(--hx-type-size-sm);
		white-space: nowrap;
	}
	.pf-box :is(th, td) {
		padding: var(--hx-space-4);
		text-align: center;
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.pf-box th:first-child {
		text-align: left;
		position: sticky;
		left: 0;
		background: var(--oh-card, var(--hx-color-surface));
	}
	.pf-box td button {
		display: block;
		margin: auto;
		border: 0;
		color: inherit;
		background: transparent;
		cursor: pointer;
		font-weight: var(--hx-style-weight-semibold);
		min-width: 44px;
		min-height: 34px;
		border-radius: var(--hx-radius);
	}
	.pf-box td button:hover {
		background: var(--hx-color-surface-raised);
	}
	.pf-box td.on button {
		color: var(--oh-info, var(--hx-color-info));
	}
</style>
