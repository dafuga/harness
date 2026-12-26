<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { ExplorerModulesCatalog } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory.types';
	import EmptyMessage from './EmptyMessage.svelte';
	import ListRow from './ListRow.svelte';

	let { modules, query = '' }: { modules?: ExplorerModulesCatalog; query?: string } = $props();

	let openGroups = $state<Record<string, boolean>>({});
	const term = $derived(query.trim().toLowerCase());

	const shared = $derived(
		(modules?.shared ?? []).filter(
			(mod) =>
				!term ||
				[mod.name, mod.job, ...mod.usedBy].some((field) => field.toLowerCase().includes(term))
		)
	);

	const totalPlaces = $derived(
		(modules?.shared ?? []).reduce((sum, mod) => sum + mod.usedBy.length, 0)
	);

	const stepGroups = $derived.by(() => {
		const filtered = (modules?.designSteps ?? []).filter(
			(step) =>
				!term ||
				[step.id, step.summary, ...step.factories].some((field) =>
					field.toLowerCase().includes(term)
				)
		);
		const repeated = filtered.filter((step) => step.factories.length > 1);
		const single = filtered.filter((step) => step.factories.length <= 1);
		return [
			...(repeated.length
				? [{ key: 'repeated', title: 'Same step in several factories', steps: repeated }]
				: []),
			...(single.length ? [{ key: 'single', title: 'Factory design steps', steps: single }] : [])
		];
	});

	function isOpen(key: string): boolean {
		return !!term || !!openGroups[key];
	}

	function toggle(key: string) {
		openGroups = { ...openGroups, [key]: !openGroups[key] };
	}

	function userLabel(count: number): string {
		if (count === 0) return 'Not used yet';
		return count === 1 ? '1 user' : `${count} users`;
	}

	function factoryLabel(factories: readonly string[]): string {
		return factories.length > 1
			? `${factories.length} factories: ${factories.join(', ')}`
			: (factories[0] ?? 'Unknown factory');
	}
</script>

<hx-section
	class="pmt-wrap"
	data-part="ProjectModulesTab"
	data-harness-component="project-modules-tab"
	aria-label="Modules"
>
	{#if !modules}
		<EmptyMessage
			title="No modules listed yet"
			text="Module data is not available for this project."
		/>
	{:else if !shared.length && !stepGroups.length}
		<EmptyMessage title="No matching modules" text="Try a different search." />
	{:else}
		{#if !term}
			<hx-div class="pmt-top">
				<hx-div class="oh-group pmt-stat">
					<hx-p class="pmt-num">{modules.shared.length}</hx-p>
					<hx-p class="pmt-sub">shared modules</hx-p>
				</hx-div>
				<hx-div class="oh-group pmt-stat">
					<hx-p class="pmt-num">{totalPlaces}</hx-p>
					<hx-p class="pmt-sub">places using them now</hx-p>
				</hx-div>
			</hx-div>
		{/if}
		{#if shared.length}
			<hx-div class="oh-group">
				<hx-div class="pmt-head">
					<hx-h2>Shared modules</hx-h2>
					<hx-span class="pmt-count">{shared.length}</hx-span>
				</hx-div>
				<hx-div class="pmt-rows">
					{#each shared as mod (mod.name)}
						<ListRow title={mod.name} quietLine={mod.job}>
							{#snippet actions()}
								<hx-span class="pmt-pill">{userLabel(mod.usedBy.length)}</hx-span>
							{/snippet}
						</ListRow>
					{/each}
				</hx-div>
			</hx-div>
		{/if}
		{#if stepGroups.length}
			<hx-h3 class="pmt-sec-title">Steps in the design</hx-h3>
			{#each stepGroups as group (group.key)}
				{@const open = isOpen(group.key)}
				<hx-div class="oh-group pmt-group">
					<hx-button
						type="button"
						class="pmt-toggle"
						aria-expanded={open}
						onclick={() => toggle(group.key)}
					>
						<hx-span class="pmt-gtitle">{group.title}</hx-span>
						<hx-span class="pmt-count">{group.steps.length}</hx-span>
					</hx-button>
					{#if open}
						<hx-div class="pmt-rows">
							{#each group.steps as step (step.id)}
								<ListRow title={step.id} quietLine={factoryLabel(step.factories)}>
									{#snippet actions()}
										<hx-span class="pmt-pill">{step.kind}</hx-span>
									{/snippet}
								</ListRow>
							{/each}
						</hx-div>
					{/if}
				</hx-div>
			{/each}
		{/if}
	{/if}
</hx-section>

<style>
	.pmt-wrap {
		display: grid;
		gap: var(--hx-space-12);
	}
	.pmt-top {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--hx-space-8);
	}
	.pmt-stat {
		margin: 0;
		padding: var(--hx-space-12);
		display: grid;
		gap: var(--hx-space-4);
	}
	.pmt-num {
		margin: 0;
		font-size: var(--hx-type-size-xl);
		font-weight: var(--hx-style-weight-semibold);
		color: var(--hx-color-text);
	}
	.pmt-sub,
	.pmt-count {
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.pmt-head {
		display: flex;
		align-items: baseline;
		gap: var(--hx-space-8);
		margin-bottom: var(--hx-space-8);
	}
	.pmt-head h2,
	.pmt-sec-title {
		margin: 0;
		font-size: var(--hx-type-size-md);
		font-weight: var(--hx-style-weight-semibold);
	}
	.pmt-group {
		margin: 0;
	}
	.pmt-toggle {
		width: 100%;
		min-height: 44px;
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		background: transparent;
		border: 0;
		padding: 0;
		color: var(--hx-color-text);
		text-align: left;
		cursor: pointer;
	}
	.pmt-gtitle {
		font-weight: var(--hx-style-weight-semibold);
		font-size: var(--hx-type-size-sm);
	}
	.pmt-rows {
		border-top: var(--hx-border-thin) solid var(--oh-line, var(--hx-color-border));
		margin-top: var(--hx-space-8);
	}
	.pmt-pill {
		flex: none;
		padding: var(--hx-space-2) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--oh-line, var(--hx-color-surface-raised));
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-medium);
	}
</style>
