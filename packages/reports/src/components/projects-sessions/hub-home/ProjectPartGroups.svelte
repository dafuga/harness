<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { ProjectCommitBuildContext } from './partCommitBuild.types';
	import type {
		ProjectCategory,
		ProjectPart
	} from '$reports/lib/projects-sessions/hub-home/ProjectsFactory.types';
	import { groupProjectParts } from '$reports/lib/projects-sessions/hub-home/projectPartGroups';
	import PartCard from './PartCard.svelte';

	let {
		parts,
		category,
		isCatalog,
		autoOpen = false,
		commitBuild,
		selectedId,
		onOpen
	}: {
		parts: readonly ProjectPart[];
		category: ProjectCategory;
		isCatalog: boolean;
		autoOpen?: boolean;
		commitBuild?: ProjectCommitBuildContext;
		selectedId?: string;
		onOpen: (part: ProjectPart, trigger: HTMLElement) => void;
	} = $props();

	let opened = $state<Record<string, boolean>>({});
	const groups = $derived(groupProjectParts(parts, category, isCatalog));

	function isOpen(id: string): boolean {
		return autoOpen || !!opened[id];
	}

	function toggle(id: string) {
		opened = { ...opened, [id]: !opened[id] };
	}
</script>

<hx-div class="ppg-list" data-part="ProjectPartGroups" data-harness-component="project-part-groups">
	{#each groups as group (group.id)}
		{@const expanded = isOpen(group.id)}
		<hx-section class="oh-group ppg-box" aria-label={group.title}>
			<hx-button
				type="button"
				class="ppg-head"
				aria-expanded={expanded}
				onclick={() => toggle(group.id)}
			>
				<hx-strong class="ppg-title">{group.title}</hx-strong>
				<hx-span class="ppg-count">{group.parts.length}</hx-span>
				{#if group.workCount > 0}
					<hx-span class="ppg-work">{group.workCount} with work</hx-span>
				{/if}
				<hx-span class="ppg-spacer"></hx-span>
				<hx-span class="ppg-chevron" class:ppg-open={expanded} aria-hidden="true">›</hx-span>
			</hx-button>
			{#if expanded}
				<hx-div class="cards ppg-cards">
					{#each group.parts as part (part.id)}
						{@const meta = commitBuild?.parts?.[part.id]}
						<PartCard
							{part}
							commit={meta?.commit}
							build={meta?.build}
							selected={selectedId === part.id}
							onOpen={(trigger) => onOpen(part, trigger)}
						/>
					{/each}
				</hx-div>
			{/if}
		</hx-section>
	{/each}
</hx-div>

<style>
	.ppg-list {
		display: grid;
		gap: var(--hx-space-10);
	}
	.ppg-box {
		padding: 0;
	}
	.ppg-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8);
		width: 100%;
		min-height: 48px;
		padding: var(--hx-space-12) var(--hx-space-16);
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.ppg-title {
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
	}
	.ppg-count {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.ppg-work {
		padding: var(--hx-space-2) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-primary-tint);
		color: var(--hx-color-primary);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
	}
	.ppg-spacer {
		flex: 1 1 auto;
	}
	.ppg-chevron {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-lg);
		line-height: 1;
		transition: transform 0.15s ease;
	}
	.ppg-chevron.ppg-open {
		transform: rotate(90deg);
	}
	.ppg-cards {
		padding: 0 var(--hx-space-16) var(--hx-space-16);
	}
	@media (max-width: 760px) {
		.ppg-head {
			padding: var(--hx-space-10) var(--hx-space-12);
		}
		.ppg-cards {
			padding: 0 var(--hx-space-12) var(--hx-space-12);
		}
	}
</style>
