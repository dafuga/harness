<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_omo5b2hy5n -->
<script lang="ts">
	import DataTable from '../../shared-primitives/DataTable.svelte';
	import BuildBadge from './BuildBadge.svelte';
	import CommitBadge from './CommitBadge.svelte';
	import type { PartCommitBuildData } from './partCommitBuild.types';
	import type { PlatformProgress } from './PlatformMatrix.types';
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
		progress = {},
		intro = '',
		choose
	}: {
		platforms: Platform[];
		rows: Placement[];
		platformStatus?: Readonly<Record<string, PartCommitBuildData>>;
		/** Built and tested figures per platform; their rows are hidden without them. */
		progress?: Readonly<Record<string, PlatformProgress>>;
		/** Sentence shown before the tap hint, ending in a space. */
		intro?: string;
		choose: (id: string, kind: Kind) => void;
	} = $props();
	const active = $derived(platforms.filter(enabled));
	const hasCommit = $derived(active.some((p) => Boolean(platformStatus?.[p.id]?.commit)));
	const hasBuild = $derived(active.some((p) => Boolean(platformStatus?.[p.id]?.build)));
	const labels: Partial<Record<Kind, string>> = {
		'App factories': 'Front end factories',
		'Server factories': 'Back end factories'
	};
	const tools = $derived(
		platforms.some((p) => p.id === 'cli')
			? []
			: rows.filter((r) => r.kind === 'Build tools').map((r) => r.part.id)
	);
	const shown = $derived(
		kinds.filter(
			(kind) =>
				(kind === 'Build tools' && tools.length) ? false : rows.some((r) => r.kind === kind) || platforms.some((p) => progress[p.id]?.cells?.[kind])
		)
	);
	const hasPercent = $derived(active.some((p) => progress[p.id]?.builtPercent !== undefined));
	const hasTests = $derived(active.some((p) => progress[p.id]?.tests));
	const firstKind = (id: string) => kinds.find((kind) => rows.some((r) => r.kind === kind && r.on.includes(id)));
	const screenless = (id: string) => id === 'worker' || id === 'server';
</script>

<hx-section class="pf-box" data-part="PlatformMatrix">
	<hx-h2>Platforms</hx-h2>
	<hx-p
		>{`${intro}Tap a platform to see its pages, components and factories.${rows.some((r) => r.kind === 'Adapters') ? ' Adapters are written for one platform.' : ''}`}</hx-p
	>
	<DataTable label="Platforms of this project" className="pf-matrix">
		{#snippet header()}<hx-tr
				><hx-th scope="col"></hx-th>{#each platforms as p (p.id)}<hx-th scope="col"
						>{#if enabled(p) && firstKind(p.id)}<hx-button
								type="button"
								onclick={() => choose(p.id, firstKind(p.id)!)}>{progress[p.id]?.title ?? p.name}</hx-button
							>{:else}{progress[p.id]?.title ?? p.name}{/if}{#if progress[p.id]?.heading}<hx-span class="pf-sub"
								>{progress[p.id]?.heading}</hx-span
							>{/if}</hx-th
					>{/each}</hx-tr
			>{/snippet}

		<hx-tr
			><hx-th scope="row">Runs as</hx-th>{#each platforms as p (p.id)}<hx-td
					>{#if enabled(p)}<hx-span class="pf-runs">{p.name}</hx-span>
						<hx-span class="pf-remark">· {p.technology}</hx-span>{:else}<hx-span class="pf-remark"
							>Not set up</hx-span
						>{/if}</hx-td
				>{/each}</hx-tr
		>
		{#each shown as kind (kind)}
			{@const group = rows.filter((r) => r.kind === kind)}
			<hx-tr
				><hx-th scope="row">{labels[kind] ?? kind}</hx-th>
				{#each platforms as p (p.id)}
					{@const n = group.filter((r) => r.on.includes(p.id)).length}
					{@const cell = progress[p.id]?.cells?.[kind]}
					<hx-td class:on={kind === 'Adapters' && n > 0}
						>{#if !enabled(p)}<hx-span class="pf-remark">Not set up</hx-span>
						{:else if n}<hx-button
								type="button"
								aria-label={n + ' ' + kind.toLowerCase() + ' on ' + p.name}
								onclick={() => choose(p.id, kind)}>{cell?.text ?? n}</hx-button
							>{#if cell?.remark}<hx-span class="pf-remark">{' · ' + cell.remark}</hx-span>{/if}
						{:else if cell}{cell.text}{#if cell.remark}<hx-span class="pf-remark"
									>{' · ' + cell.remark}</hx-span
								>{/if}
						{:else if screenless(p.id) && (kind === 'Pages' || kind === 'Components')}<hx-span
								class="pf-remark">None, no screen</hx-span
							>
						{:else}–{/if}</hx-td
					>
				{/each}</hx-tr
			>
		{/each}
		{#if hasPercent}
			<hx-tr
				><hx-th scope="row">Built</hx-th>{#each platforms as p (p.id)}
					{@const percent = progress[p.id]?.builtPercent}
					<hx-td
						>{#if !enabled(p)}<hx-span class="pf-remark">Not set up</hx-span
							>{:else if percent !== undefined}<hx-strong>{percent}%</hx-strong>{:else}–{/if}</hx-td
					>{/each}</hx-tr
			>
		{/if}
		{#if hasTests}
			<hx-tr
				><hx-th scope="row">Tests</hx-th>{#each platforms as p (p.id)}
					{@const tests = progress[p.id]?.tests}
					<hx-td
						>{#if !enabled(p)}<hx-span class="pf-remark">Not set up</hx-span
							>{:else if tests}<hx-span class="pf-{tests.tone ?? 'plain'}">{tests.text}</hx-span
							>{:else}–{/if}</hx-td
					>{/each}</hx-tr
			>
		{/if}
		{#if hasCommit}
			<hx-tr>
				<hx-th scope="row">Commit</hx-th>
				{#each platforms as p (p.id)}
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
				{#each platforms as p (p.id)}
					{@const meta = platformStatus?.[p.id]?.build}
					<hx-td>
						{#if meta}<BuildBadge data={meta} variant="pill" />
						{:else}–{/if}
					</hx-td>
				{/each}
			</hx-tr>
		{/if}
	</DataTable>
	{#if tools.length}<hx-p class="pf-tools"
			>Build tools run on macOS, through the harness CLI in the Mac app: {#each tools as tool, i (tool)}<hx-code
					>{tool}</hx-code
				>{i < tools.length - 1 ? ', ' : '.'}{/each}</hx-p
		>{/if}
</hx-section>

<style>
	.pf-box {
		display: grid;
		gap: var(--hx-space-4);
		padding: var(--hx-space-16);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-large);
		background: var(--oh-card, var(--hx-color-surface-raised));
		line-height: var(--hx-style-leading-normal);
		text-align: left;
	}
	.pf-box :is(h2, p) {
		margin: 0;
	}
	.pf-box h2 {
		line-height: calc(var(--hx-space-20) + var(--hx-border-thin));
		font-size: var(--hx-type-size-md);
		font-weight: var(--hx-style-weight-bold);
	}
	.pf-box p {
		margin-bottom: var(--hx-space-4);
		line-height: var(--hx-space-20);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.pf-box :global(.pf-matrix) {
		overflow-x: auto;
	}
	/* The design has no scroll hint; the cut-off column shows there is more. */
	.pf-box :global(.table-note) {
		display: none;
	}
	.pf-box :global(.pf-matrix table) {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--hx-type-size-sm);
	}
	.pf-box :is(th, td) {
		min-width: 120px;
		text-align: left;
		vertical-align: top;
	}
	.pf-box th {
		padding: var(--hx-space-8) var(--hx-space-6);
		font-weight: var(--hx-style-weight-semibold);
	}
	.pf-box td {
		padding: var(--hx-space-4) var(--hx-space-4) var(--hx-space-6);
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.pf-box :global(tbody th) {
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.pf-box th:first-child {
		padding-left: 0;
		white-space: nowrap;
	}
	.pf-box :global(thead th) {
		padding-top: var(--hx-space-10);
	}
	.pf-box :global(thead th),
	.pf-box :global(thead button),
	.pf-box :global(thead .pf-sub) {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.pf-box th:first-child {
		position: sticky;
		left: 0;
		background: var(--oh-card, var(--hx-color-surface-raised));
	}
	.pf-box button {
		border: 0;
		padding: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.pf-box :global(thead button) {
		padding: var(--hx-space-4) var(--hx-space-8);
		font-weight: var(--hx-style-weight-semibold);
	}
	.pf-box td button {
		min-height: var(--hx-space-30);
		font-weight: var(--hx-style-weight-semibold);
	}
	.pf-box td.on button {
		color: var(--oh-info, var(--hx-color-info));
	}
	.pf-box .pf-tools {
		margin: calc(var(--hx-space-4) * -1) 0 0;
	}
	.pf-box code {
		font-family: var(--hx-font-family-code);
	}
	.pf-box :global(tbody tr) {
		height: calc(var(--hx-space-36) + var(--hx-space-2));
	}
	@media (min-width: 641px) {
		.pf-box :global(thead tr) {
			height: calc(var(--hx-space-42) * 2);
		}
	}
	.pf-sub {
		display: block;
	}
	.pf-remark {
		color: var(--hx-color-text-muted);
	}
	.pf-ok {
		color: var(--hx-color-success);
	}
	.pf-warn {
		color: var(--hx-color-warning);
	}
	.pf-error {
		color: var(--hx-color-error);
	}
</style>
