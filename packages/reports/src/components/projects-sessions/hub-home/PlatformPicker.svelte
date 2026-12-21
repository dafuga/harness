<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_vfsx6aq7fc -->
<script lang="ts">
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import { iconFor } from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
	import { PREVIEW_SCREEN_SIZES, platformEffectiveScreenSize } from './previewPlatform';
	import type { PreviewPlatformOption } from './previewHeader.types';
	import type { PlatformPickerProps } from './PlatformPicker.types';
	import './PlatformPicker.css';

	let {
		projectName,
		platforms,
		selectedPlatformId = null,
		screenSize = 'auto',
		open = false,
		onToggleOpen,
		onSelectPlatform,
		onSelectScreenSize
	}: PlatformPickerProps = $props();

	let rootEl = $state<HTMLElement>();
	const current = $derived(
		selectedPlatformId
			? (platforms.find((item) => item.id === selectedPlatformId && !item.disabled) ?? null)
			: null
	);
	const effectiveSize = $derived(platformEffectiveScreenSize(screenSize, current?.id));
	const sizeLockedBy = $derived(
		current && (current.id === 'ios' || current.id === 'android' || current.id === 'macos')
			? current.name
			: null
	);

	function platformMeta(option: PreviewPlatformOption): string {
		if (option.disabled) return 'Not set up';
		const prefix = option.hasUi ? '' : 'No screen';
		const pct =
			option.builtPercent != null
				? option.hasUi
					? `${option.builtPercent}% built`
					: `${option.builtPercent}%`
				: '';
		return [prefix, pct].filter(Boolean).join(' · ');
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && open) {
			event.stopPropagation();
			onToggleOpen?.(false);
		}
	}

	function handleOutside(event: MouseEvent) {
		if (!open || !rootEl) return;
		if (event.target instanceof Node && !rootEl.contains(event.target)) {
			onToggleOpen?.(false);
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} onclick={handleOutside} />

{#if platforms.length > 0}
	<hx-div
		class="plf-wrap"
		bind:this={rootEl}
		data-part="PlatformPicker"
		data-harness-component="platform-picker"
	>
		<hx-button
			type="button"
			class="plf-k"
			class:on={Boolean(current)}
			aria-haspopup="menu"
			aria-expanded={open}
			aria-label={`Platform: ${current ? current.name : 'All'}`}
			title="See this page on one platform"
			onclick={() => onToggleOpen?.(!open)}
		>
			{#if current}
				<hx-svg
					width="17"
					height="17"
					viewBox="0 0 24 24"
					stroke="currentColor"
					fill="none"
					stroke-width="1.7"
					stroke-linejoin="round"
					stroke-linecap="round"
					aria-hidden="true"
				>
					<hx-svg-path d={iconFor(current.id)} />
				</hx-svg>
			{:else}
				<HarnessIcon name="layers" size={17} />
			{/if}
			<hx-span>{current ? current.name : 'Platform'}</hx-span>
		</hx-button>

		{#if open}
			<hx-div class="pvmn plat" role="menu" aria-label="Platform">
				<hx-p class="plf-m">From the {projectName} Platforms page</hx-p>
				<hx-button
					type="button"
					class="nav"
					class:on={!current}
					role="menuitemradio"
					aria-checked={!current}
					onclick={() => {
						onSelectPlatform?.(null);
						onToggleOpen?.(false);
					}}
				>
					<HarnessIcon name="layers" size={17} />
					<hx-span class="nav-label">All platforms</hx-span>
					<hx-span class="nav-meta">The design</hx-span>
				</hx-button>

				{#each platforms as option (option.id)}
					{@const active = current?.id === option.id}
					<hx-button
						type="button"
						class="nav"
						class:on={active}
						role="menuitemradio"
						aria-checked={active}
						disabled={option.disabled}
						aria-disabled={option.disabled ? 'true' : undefined}
						onclick={() => {
							if (option.disabled) return;
							onSelectPlatform?.(option.id);
							onToggleOpen?.(false);
						}}
					>
						<hx-svg
							width="17"
							height="17"
							viewBox="0 0 24 24"
							stroke="currentColor"
							fill="none"
							stroke-width="1.7"
							stroke-linejoin="round"
							stroke-linecap="round"
							aria-hidden="true"
						>
							<hx-svg-path d={iconFor(option.id)} />
						</hx-svg>
						<hx-span class="nav-label">{option.name}</hx-span>
						{#if platformMeta(option)}
							<hx-span class="nav-meta">{platformMeta(option)}</hx-span>
						{/if}
					</hx-button>
				{/each}

				<hx-p class="plf-m plf-sz">
					Screen size{sizeLockedBy ? `, set by ${sizeLockedBy}` : ''}
				</hx-p>
				{#each PREVIEW_SCREEN_SIZES as sizeOpt (sizeOpt.id)}
					{@const active = effectiveSize === sizeOpt.id}
					<hx-button
						type="button"
						class="nav"
						class:on={active}
						role="menuitemradio"
						aria-checked={active}
						onclick={() => {
							onSelectScreenSize?.(sizeOpt.id);
							onToggleOpen?.(false);
						}}
					>
						<HarnessIcon
							name={sizeOpt.id === 'auto'
								? 'expand'
								: sizeOpt.id === 'phone'
									? 'phone'
									: sizeOpt.id === 'desktop'
										? 'desktop'
										: 'platforms'}
							size={17}
						/>
						<hx-span class="nav-label">{sizeOpt.label}</hx-span>
						{#if sizeOpt.hint}
							<hx-span class="nav-meta">{sizeOpt.hint}</hx-span>
						{/if}
					</hx-button>
				{/each}
			</hx-div>
		{/if}
	</hx-div>
{/if}
