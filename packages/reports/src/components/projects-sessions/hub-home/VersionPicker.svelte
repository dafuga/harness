<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import ListRow from './ListRow.svelte';
	import {
		VERSION_PICKER_TABS,
		defaultPickerTab,
		emptyPickerMessage,
		formatBuildSubtitle,
		formatBuildTitle,
		formatNearestBuildLabel,
		formatPrototypeTitle,
		groupPrototypeVersions,
		mapToneToDot
	} from './VersionPicker';
	import type { CompareKey, VersionPickerProps, VersionPickerTab } from './VersionPicker.types';
	import './VersionPicker.css';

	let {
		projectName,
		options,
		selectedKey,
		activeTab,
		onTabChange,
		onPick,
		onClose
	}: VersionPickerProps = $props();

	let localTab = $state<VersionPickerTab | null>(null);
	const tab = $derived<VersionPickerTab>(activeTab ?? localTab ?? defaultPickerTab(selectedKey));
	const protoGroups = $derived(groupPrototypeVersions(options.prototypeVersions));

	function selectTab(next: VersionPickerTab) {
		localTab = next;
		onTabChange?.(next);
	}

	function pick(key: CompareKey) {
		onPick?.(key);
	}
</script>

<hx-section
	class="pvs"
	aria-label="Compare with"
	data-part="VersionPicker"
	data-harness-component="version-picker"
	data-tab={tab}
>
	<hx-div class="pt">
		<hx-strong>Compare with</hx-strong>
		{#if onClose}
			<hx-button
				type="button"
				class="vp-close"
				aria-label="Close versions"
				title="Close versions"
				onclick={onClose}
			>
				<HarnessIcon name="close" size={18} />
			</hx-button>
		{/if}
	</hx-div>

	<hx-div class="cvt">
		<hx-div class="seg" role="group" aria-label="Version source">
			{#each VERSION_PICKER_TABS as item (item.id)}
				<hx-button
					type="button"
					class:on={tab === item.id}
					aria-pressed={tab === item.id}
					data-tab-option={item.id}
					onclick={() => selectTab(item.id)}
				>
					{item.label}
				</hx-button>
			{/each}
		</hx-div>
	</hx-div>

	<hx-div class="pvl" data-s={`cvv-${tab}`}>
		{#if tab === 'env'}
			{#if !options.environments.length}
				<EmptyMessage text={emptyPickerMessage('env', projectName)} />
			{:else}
				{#each options.environments as env (env.key)}
					{@const isSelected = selectedKey === env.key}
					<hx-div class="vp-row" class:is-disabled={Boolean(env.soon)} data-key={env.key}>
						<ListRow
							title={env.name}
							quietLine={env.subtitle}
							dotColor={mapToneToDot(env.tone)}
							open={env.soon ? undefined : () => pick(env.key)}
						>
							{#snippet actions()}
								{#if isSelected}
									<hx-span class="vp-pill info">Comparing</hx-span>
								{/if}
							{/snippet}
						</ListRow>
					</hx-div>
				{/each}
			{/if}
		{:else if tab === 'build'}
			{#if !options.builds.length}
				<EmptyMessage text={emptyPickerMessage('build', projectName)} />
			{:else}
				{#each options.builds as build (build.key)}
					{@const isSelected = selectedKey === build.key}
					{@const deployedIn = build.environments.join(', ')}
					<hx-div class="vp-row" class:is-disabled={!build.openable} data-key={build.key}>
						<ListRow
							title={formatBuildTitle(build.version, build.builtAt)}
							quietLine={formatBuildSubtitle(
								build.commit,
								build.note,
								build.openable ? undefined : build.unavailableReason
							)}
							open={build.openable ? () => pick(build.key) : undefined}
						>
							{#snippet actions()}
								{#if isSelected}
									<hx-span class="vp-pill info">Comparing</hx-span>
								{:else if deployedIn}
									<hx-span class="vp-pill">{deployedIn}</hx-span>
								{/if}
							{/snippet}
						</ListRow>
						{#if !build.openable && build.nearestKey}
							<hx-button
								type="button"
								class="vp-fallback"
								data-nearest-key={build.nearestKey}
								onclick={() => build.nearestKey && pick(build.nearestKey)}
							>
								{formatNearestBuildLabel(build.nearestKey)}
							</hx-button>
						{/if}
					</hx-div>
				{/each}
			{/if}
		{:else if !protoGroups.length}
			<EmptyMessage text={emptyPickerMessage('proto', projectName)} />
		{:else}
			{#each protoGroups as group (group.planId)}
				{#if protoGroups.length > 1}
					<hx-div class="cvg">{group.planTitle}</hx-div>
				{/if}
				{#each group.versions as item (item.key)}
					{@const isSelected = selectedKey === item.key}
					<hx-div class="vp-row" data-key={item.key}>
						<ListRow
							title={formatPrototypeTitle(item.version, item.latest)}
							quietLine={item.note}
							open={() => pick(item.key)}
						>
							{#snippet actions()}
								{#if isSelected}
									<hx-span class="vp-pill info">Comparing</hx-span>
								{/if}
							{/snippet}
						</ListRow>
					</hx-div>
				{/each}
			{/each}
		{/if}
	</hx-div>
</hx-section>
