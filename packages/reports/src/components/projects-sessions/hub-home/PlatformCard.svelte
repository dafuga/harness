<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import BuildBadge from './BuildBadge.svelte';
	import CommitBadge from './CommitBadge.svelte';
	import type { BuildBadgeData } from './commitBuild.types';
	import type { PartCommitInfo } from './partCommitBuild.types';
	import {
		counts,
		iconFor,
		platformRelease
	} from '$reports/lib/projects-sessions/hub-home/platformsView';
	import type {
		Platform,
		Placement
	} from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
	let {
		p,
		rows,
		commit = null,
		build = null,
		choose,
		children
	}: {
		p: Platform;
		rows: Placement[];
		commit?: PartCommitInfo | null;
		build?: BuildBadgeData | null;
		choose?: () => void;
		children?: import('svelte').Snippet;
	} = $props();
	const release = $derived(platformRelease(p));
	function statusTone(status: string) {
		const s = status.trim().toLowerCase();
		if (s === 'live' || s === 'up to date') return 'ok';
		if (s === 'not set up') return 'muted';
		if (
			s === 'release unknown' ||
			s === 'beta' ||
			s === 'in review' ||
			s === 'not built' ||
			s === 'update ready'
		)
			return 'warn';
		return 'neutral';
	}
</script>

<hx-article class="pf-box" data-part="PlatformCard">
	<hx-div class="pf-head">
		<hx-span class="pf-icon"
			><hx-svg
				width="22"
				height="22"
				viewBox="0 0 24 24"
				stroke="currentColor"
				fill="none"
				stroke-width="1.7"
				stroke-linejoin="round"
				stroke-linecap="round"
				aria-hidden="true"><hx-svg-path d={iconFor(p.id)} /></hx-svg
			></hx-span
		>
		{#if choose}
			<hx-button class="pf-link" type="button" onclick={choose}
				><hx-strong>{p.name}</hx-strong><hx-span>{p.technology}</hx-span></hx-button
			>
		{:else}<hx-h2>{p.name}</hx-h2>{/if}
		<hx-span class="pd-pill" data-tone={statusTone(p.status)}>{p.status}</hx-span>
	</hx-div>
	{#snippet version()}
		{#if release.version}
			<hx-strong>{release.version}</hx-strong>{#if release.details}
				{' · '}{release.details}{/if}
		{:else}No version yet{/if}
	{/snippet}
	{#if choose}
		<hx-p>{@render version()}</hx-p>
		{#if commit || build}
			<hx-div class="pf-status-row">
				{#if commit}<CommitBadge
						commit={commit.commit}
						stateInfo={commit.stateInfo}
						variant="mini"
					/>{/if}
				{#if build}<BuildBadge data={build} variant="pill" />{/if}
			</hx-div>
		{/if}
		<hx-div class="pf-row">
			<hx-span class="pf-counts">
				{#each counts(rows, p.id) as c}
					<hx-span
						><hx-strong>{c.n}</hx-strong>
						{(c.n === 1
							? c.kind.replace(/ies$/, 'y').replace(/s$/, '')
							: c.kind
						).toLowerCase()}</hx-span
					>
				{:else}Nothing runs here yet{/each}
			</hx-span>
			{@render children?.()}
		</hx-div>
	{:else}
		<hx-p>{p.description}</hx-p>
		{#if commit || build}
			<hx-div class="pf-status-row">
				{#if commit}<CommitBadge
						commit={commit.commit}
						stateInfo={commit.stateInfo}
						variant="mini"
					/>{/if}
				{#if build}<BuildBadge data={build} variant="pill" />{/if}
			</hx-div>
		{/if}
		<DetailList rows={['Version', 'Built with', 'Code']} rowKey={(row) => row} grouped={false}>
			{#snippet label(row)}{row}{/snippet}
			{#snippet children(row)}{#if row === 'Version'}{@render version()}{:else}{row === 'Code'
						? p.path
						: p.technology}{/if}{/snippet}
		</DetailList>
		{@render children?.()}
	{/if}
</hx-article>

<style>
	.pf-box {
		overflow-wrap: anywhere;
	}
	.pf-head .pd-pill {
		flex: none;
	}
	.pf-status-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-6) var(--hx-space-8);
		min-width: 0;
	}

	.pf-head {
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
	}
	.pf-icon {
		display: grid;
		place-items: center;
		background: var(--hx-color-surface-raised);
		flex: 0 0 40px;
		height: 40px;
		border-radius: var(--hx-radius-large);
	}
	.pf-head :is(h2, button) {
		flex: 1;
		text-align: left;
	}
	.pf-head .pf-link {
		padding: 0;
		border: 0;
		background: transparent;
		min-width: 0;
		color: inherit;
		line-height: var(--hx-style-leading-compact);
	}
	.pf-link strong {
		display: block;
		font-size: var(--hx-type-size-base);
	}
	.pf-link::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.pf-link span {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.pf-box :global(dl) {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--hx-space-8) var(--hx-space-20);
		font-size: var(--hx-type-size-sm);
	}
	.pf-box :global(dd) {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
