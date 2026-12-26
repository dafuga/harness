<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_omo5b2hy5n -->
<script lang="ts">
	import '$reports/lib/styles/hub-home/platforms.css';
	import DataTable from '../../shared-primitives/DataTable.svelte';
	import BuildBadge from './BuildBadge.svelte';
	import CommitBadge from './CommitBadge.svelte';
	import type { PartCommitBuildData } from './partCommitBuild.types';
	import type { PlatformProgress } from './PlatformMatrix.types';
	import { kinds, enabled, comparisonKinds, platformComparison } from '$reports/lib/projects-sessions/hub-home/platformsView';
	import type {
		Platform,
		Placement,
		Kind
	} from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
	let {
		mode = 'summary',
		platforms,
		rows,
		platformStatus,
		progress = {},
		intro = '',
		choose
	}: {
		mode?: 'summary' | 'comparison' | 'placement';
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
	const comparison = $derived(mode === 'comparison');
	const placement = $derived(mode === 'placement');
	const columns = $derived(comparison ? platformComparison(platforms, rows, platformStatus) : []);
	const visible = $derived(comparison ? columns.map((c) => c.platform) : placement ? active : platforms);
	const hasCommit = $derived(!comparison && active.some((p) => Boolean(platformStatus?.[p.id]?.commit)));
	const hasBuild = $derived(!comparison && active.some((p) => Boolean(platformStatus?.[p.id]?.build)));
	const labels: Partial<Record<Kind, string>> = {
		'App factories': 'Front end factories',
		'Server factories': 'Back end factories'
	};
	const tools = $derived(
		mode !== 'summary' || platforms.some((p) => p.id === 'cli')
			? []
			: rows.filter((r) => r.kind === 'Build tools').map((r) => r.part.id)
	);
	const shown = $derived(
		comparison ? comparisonKinds : kinds.filter(
			(kind) =>
				(kind === 'Build tools' && tools.length) ? false : rows.some((r) => r.kind === kind) || platforms.some((p) => progress[p.id]?.cells?.[kind])
		)
	);
	const hasPercent = $derived(comparison || active.some((p) => progress[p.id]?.builtPercent !== undefined));
	const hasTests = $derived(comparison || active.some((p) => progress[p.id]?.tests));
	const firstKind = (id: string) => kinds.find((kind) => rows.some((r) => r.kind === kind && r.on.includes(id)));
	const screenless = (id: string) => id === 'worker' || id === 'server';
</script>

<hx-section class="pf-box" data-view={mode} data-part="PlatformMatrix">
	<hx-h2>{placement ? 'What runs where' : 'Platforms'}</hx-h2>
	<hx-p
		>{`${intro}${placement ? 'Platforms with a screen share the same pages and components.' : 'Tap a platform to see its pages, components and factories.'}${rows.some((r) => r.kind === 'Adapters') ? ' Adapters are written for one platform.' : ''}`}</hx-p
	>
	<DataTable label={placement ? 'What runs where' : 'Platforms of this project'} className="pf-matrix">
		{#snippet header()}<hx-tr
				><hx-th scope="col">{placement ? 'Kind' : ''}</hx-th>{#each visible as p, i (p.id)}
					{@const title = columns[i]?.title ?? progress[p.id]?.title ?? p.name}
					{@const heading = columns[i]?.heading ?? progress[p.id]?.heading}
					<hx-th scope="col"
						>{#if !placement && enabled(p) && firstKind(p.id)}<hx-button
								type="button"
								onclick={() => choose(p.id, firstKind(p.id)!)}>{title}</hx-button
							>{:else}{title}{/if}{#if heading}<hx-span class="pf-sub"
								>{heading}</hx-span
							>{/if}</hx-th
					>{/each}</hx-tr
			>{/snippet}

		{#if !placement}
			<hx-tr
			><hx-th scope="row">Runs as</hx-th>{#each visible as p, i (p.id)}<hx-td
					>{#if enabled(p)}
						{#each columns[i]?.active ?? [p] as member (member.id)}
							<hx-span class="pf-runs">{member.name} <hx-span class="pf-remark">· {member.technology}</hx-span></hx-span>
						{/each}{:else}<hx-span class="pf-remark"
							>Not set up</hx-span
						>{/if}</hx-td
				>{/each}</hx-tr
		>
		{/if}
		{#each shown as kind (kind)}
			{@const group = rows.filter((r) => r.kind === kind)}
			<hx-tr
				><hx-th scope="row">{mode === 'summary' ? labels[kind] ?? kind : kind}</hx-th>
				{#each visible as p, i (p.id)}
					{@const matches = comparison ? columns[i].placements.filter((r) => r.kind === kind) : group.filter((r) => r.on.includes(p.id))}
					{@const n = matches.length}
					{@const target = columns[i]?.active.find((member) => matches.every((r) => r.on.includes(member.id))) ?? (comparison ? undefined : p)}
					{@const cell = progress[p.id]?.cells?.[kind]}
					<hx-td class:on={kind === 'Adapters' && n > 0}
						>{#if !enabled(p)}<hx-span class="pf-remark">Not set up</hx-span>
						{:else if n && target}<hx-button
								type="button"
								aria-label={n + ' ' + kind.toLowerCase() + ' on ' + target.name}
								onclick={() => choose(target.id, kind)}>{cell?.text ?? n}</hx-button
							>{#if cell?.remark}<hx-span class="pf-remark">{' · ' + cell.remark}</hx-span>{/if}
						{:else if n}{n}
						{:else if cell}{cell.text}{#if cell.remark}<hx-span class="pf-remark"
									>{' · ' + cell.remark}</hx-span
								>{/if}
						{:else if !placement && screenless(p.id) && (kind === 'Pages' || kind === 'Components')}<hx-span
								class="pf-remark">None, no screen</hx-span
							>
						{:else}–{/if}</hx-td
					>
				{/each}</hx-tr
			>
		{/each}
		{#if hasPercent}
			<hx-tr
				><hx-th scope="row">{comparison ? 'Built or used' : 'Built'}</hx-th>{#each visible as p, i (p.id)}
					{@const percent = columns[i]?.percent ?? progress[p.id]?.builtPercent}
					<hx-td
						>{#if !enabled(p)}<hx-span class="pf-remark">Not set up</hx-span
							>{:else if percent !== undefined}<hx-strong>{percent}%</hx-strong>{:else}–{/if}</hx-td
					>{/each}</hx-tr
			>
		{/if}
		{#if hasTests}
			<hx-tr
				><hx-th scope="row">Tests</hx-th>{#each visible as p, i (p.id)}
					{@const tests = progress[p.id]?.tests}
					<hx-td
						>{#if !enabled(p)}<hx-span class="pf-remark">Not set up</hx-span
							>{:else if comparison}{columns[i].tests}{:else if tests}<hx-span class="pf-{tests.tone ?? 'plain'}">{tests.text}</hx-span
							>{:else}–{/if}</hx-td
					>{/each}</hx-tr
			>
		{/if}
		{#if hasCommit}
			<hx-tr>
				<hx-th scope="row">Commit</hx-th>
				{#each visible as p (p.id)}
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
				{#each visible as p (p.id)}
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
		background: var(--hx-color-hub-surface);
		line-height: var(--hx-style-leading-normal);
		text-align: left;
	}
	.pf-box :is(h2, p) {
		margin: 0;
	}
	.pf-box h2 {
		line-height: var(--hx-style-leading-badge);
		font-size: var(--hx-type-size-md);
		font-weight: var(--hx-style-weight-bold);
	}
	.pf-box p {
		margin-bottom: var(--hx-space-4);
		line-height: var(--hx-space-20);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
</style>
