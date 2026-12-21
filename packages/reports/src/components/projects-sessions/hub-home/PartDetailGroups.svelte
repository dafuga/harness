<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { ProjectPart } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import type { publishedGroups } from '$reports/lib/projects-sessions/hub-home/pageContracts';

	let {
		partId,
		groups,
		queued,
		running,
		onClose,
		onBrowse
	}: {
		partId: string;
		groups: ReturnType<typeof publishedGroups>;
		queued: number;
		running: number;
		onClose: () => void;
		onBrowse?: (page: string, tab: ProjectPart['category'], query?: string) => void;
	} = $props();
</script>

{#each groups as group}
	{@const tab = group.id === 'c' ? 'Components' : 'Factories'}
	{#if group.count}
		<hx-section class="pd-box" aria-label={group.title}>
			<hx-div class="pd-box-head">
				<hx-h3>{group.title}</hx-h3>
				<hx-span class="pd-mut">{group.count}</hx-span>
			</hx-div>
			<hx-p class="pd-mut">{group.hint}</hx-p>
			<hx-div class="pd-links">
				{#each group.parts.slice(0, 4) as item}
					<hx-button
						type="button"
						class="pd-chip"
						onclick={() => {
							onClose();
							onBrowse?.(partId, tab, item.id);
						}}>{item.name}</hx-button
					>
				{/each}
				{#if group.count > 4}
					<hx-button
						type="button"
						class="pd-chip"
						onclick={() => {
							onClose();
							onBrowse?.(partId, tab);
						}}>See all {group.count}</hx-button
					>
				{/if}
			</hx-div>
		</hx-section>
	{/if}
{/each}
<hx-section class="pd-box" aria-label="Queued work">
	<hx-h3>
		{queued || running ? `${queued} queued, ${running} running for this part` : 'Queued work'}
	</hx-h3>
	{#if !queued && !running}<hx-p class="pd-mut">Nothing queued.</hx-p>{/if}
</hx-section>
