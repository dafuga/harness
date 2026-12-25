<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import {
		commentCountForEnvironment,
		describeUrlRejection,
		environmentBadge,
		sanitizeAppUrl
	} from './BrowserBar';
	import type { BrowserBarProps } from './BrowserBar.types';
	import EmptyMessage from './EmptyMessage.svelte';
	import './BrowserBar.css';

	let {
		environments,
		selectedEnvironmentId = null,
		address,
		version,
		openCommentsByEnvironment,
		allowedHosts,
		loading = false,
		onPickEnvironment,
		onReload
	}: BrowserBarProps = $props();

	let envMenuOpen = $state(false);
	let menuWrap = $state<HTMLElement>();

	const activeEnv = $derived(
		environments.find((env) => env.id === selectedEnvironmentId) ?? environments[0] ?? null
	);
	const effectiveHosts = $derived(activeEnv?.allowedHosts ?? allowedHosts);
	const urlCheck = $derived(sanitizeAppUrl(address ?? activeEnv?.address, effectiveHosts));
	const displayUrl = $derived(urlCheck.ok ? urlCheck.display.replace(/^https:\/\//i, '') : '');
	const displayVersion = $derived((version ?? activeEnv?.version ?? '').trim());
	const activeBadge = $derived(activeEnv ? environmentBadge(activeEnv) : null);

	function handleWindowClick(event: MouseEvent) {
		if (!envMenuOpen || !menuWrap) return;
		if (event.target instanceof Node && !menuWrap.contains(event.target)) envMenuOpen = false;
	}
	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && envMenuOpen) {
			event.stopPropagation();
			envMenuOpen = false;
		}
	}
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleKeydown} />

<hx-div
	class="bb-bar"
	data-part="BrowserBar"
	data-harness-component="browser-bar"
	role="region"
	aria-label="Browser bar"
>
	{#if !environments.length}
		<EmptyMessage text="No environments available for this project." />
	{:else}
		<hx-div class="bb-seg" role="group" aria-label="Environments">
			{#each environments as env (env.id)}
				{@const count = commentCountForEnvironment(env, openCommentsByEnvironment)}
				<hx-button
					type="button"
					class="bb-env"
					aria-pressed={activeEnv?.id === env.id}
					disabled={!onPickEnvironment || loading}
					data-env-id={env.id}
					onclick={() => onPickEnvironment?.(env.id)}
				>
					<hx-span class="bb-env-name">{env.name.trim() || env.id}</hx-span>
					{#if count > 0}
						<hx-span
							class="bb-count"
							aria-label={`${count} open ${count === 1 ? 'comment' : 'comments'}`}>{count}</hx-span
						>
					{/if}
				</hx-button>
			{/each}
		</hx-div>

		{#if activeEnv}
			<hx-div class="bb-env-phone" bind:this={menuWrap}>
				<hx-button
					type="button"
					class="bb-env-chip"
					aria-haspopup="menu"
					aria-expanded={envMenuOpen}
					aria-label={`Environment: ${activeEnv.name.trim() || activeEnv.id}. Change`}
					disabled={!onPickEnvironment || loading}
					onclick={() => (envMenuOpen = !envMenuOpen)}
				>
					<hx-span class="bb-dot" data-state={activeBadge?.state ?? 'unknown'} aria-hidden="true"
					></hx-span>
					<hx-span>{activeEnv.name.trim() || activeEnv.id}</hx-span>
					<HarnessIcon name="chevron-down" size={14} />
				</hx-button>
				{#if envMenuOpen}
					<hx-div class="bb-env-menu" role="menu" aria-label="Choose environment">
						{#each environments as env (env.id)}
							{@const active = activeEnv.id === env.id}
							<hx-button
								type="button"
								role="menuitemradio"
								aria-checked={active}
								class="bb-env-opt"
								class:on={active}
								onclick={() => {
									onPickEnvironment?.(env.id);
									envMenuOpen = false;
								}}
							>
								<hx-span class="bb-dot" data-state={environmentBadge(env).state} aria-hidden="true"
								></hx-span>
								<hx-span>{env.name.trim() || env.id}</hx-span>
							</hx-button>
						{/each}
					</hx-div>
				{/if}
			</hx-div>
		{/if}

		<hx-div class="bb-address" class:bb-blocked={!urlCheck.ok && urlCheck.reason !== 'missing'}>
			{#if urlCheck.ok}
				<hx-span class="bb-lock" aria-hidden="true"><HarnessIcon name="lock" size={15} /></hx-span>
				<hx-span class="bb-url">{displayUrl}</hx-span>
			{:else}
				<hx-span class="bb-url" role={urlCheck.reason === 'missing' ? 'status' : 'alert'}
					>{describeUrlRejection(urlCheck.reason)}</hx-span
				>
			{/if}
			{#if displayVersion}
				<hx-span class="bb-version" data-field="version"
					><hx-span class="bb-ver-word">Version</hx-span>{' '}{displayVersion}</hx-span
				>
			{/if}
		</hx-div>

		<hx-button
			type="button"
			class="bb-reload"
			aria-label={loading ? 'Loading…' : 'Load again'}
			title={loading ? 'Loading…' : 'Load again'}
			disabled={loading || !onReload || !activeEnv}
			onclick={() => onReload?.()}
		>
			<HarnessIcon name="refresh" size={17} />
		</hx-button>
	{/if}
</hx-div>
