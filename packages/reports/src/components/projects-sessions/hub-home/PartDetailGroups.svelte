<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import FactorySplit from './FactorySplit.svelte';
	import type { Platform } from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
	import type { ProjectPart } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import type { publishedGroups } from '$reports/lib/projects-sessions/hub-home/pageContracts';

	let {
		partId,
		groups,
		queued,
		running,
		platforms = [],
		onClose,
		onBrowse
	}: {
		partId: string;
		groups: ReturnType<typeof publishedGroups>;
		queued: number;
		running: number;
		/** The project's platforms, named on the factory groups. */
		platforms?: readonly Platform[];
		onClose: () => void;
		onBrowse?: (page: string, tab: ProjectPart['category'], query?: string) => void;
	} = $props();
	const server = $derived(platforms.filter((p) => p.id === 'worker' || p.id === 'server'));
	const factories = (id: 'a' | 's') =>
		groups.find((group) => group.id === id)?.parts.map(({ id, description }) => ({ id, description })) ??
		[];
	const firstFactory = $derived(groups.find((group) => group.id !== 'c' && group.count)?.id);
	function browse(tab: ProjectPart['category'], query?: string) {
		onClose();
		onBrowse?.(partId, tab, query);
	}
</script>

{#each groups as group}
	{#if group.id === firstFactory}
		<FactorySplit
			client={{
				title: 'Shared',
				platforms: platforms
					.filter((p) => ['ios', 'macos', 'web', 'android'].includes(p.id))
					,
				factories: factories('a')
			}}
			server={{
				title: server[0]?.name ?? 'Server',
				platforms: server.slice(1),
				factories: factories('s')
			}}
			onOpen={(id) => browse('Factories', id)}
		/>
	{:else if group.id === 'c' && group.count}
		<hx-section class="pd-box" aria-label={group.title}>
			<hx-div class="pd-box-head">
				<hx-h3>{group.title}</hx-h3>
				<hx-span class="pd-mut">{group.count}</hx-span>
			</hx-div>
			<hx-p class="pd-mut">{group.hint}</hx-p>
			<hx-div class="pd-links">
				{#each group.parts.slice(0, 4) as item}
					<hx-button type="button" class="pd-chip" onclick={() => browse('Components', item.id)}
						>{item.name}</hx-button
					>
				{/each}
				{#if group.count > 4}
					<hx-button type="button" class="pd-chip" onclick={() => browse('Components')}
						>See all {group.count}</hx-button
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
