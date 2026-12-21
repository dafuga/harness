<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import {
		commentCountForEnvironment,
		describeUrlRejection,
		environmentBadge,
		sanitizeAppUrl
	} from './BrowserBar';
	import type { BrowserBarProps } from './BrowserBar.types';
	import EmptyMessage from './EmptyMessage.svelte';
	import StatusLabel from './StatusLabel.svelte';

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

	const activeEnv = $derived(
		environments.find((env) => env.id === selectedEnvironmentId) ?? environments[0] ?? null
	);
	const effectiveHosts = $derived(activeEnv?.allowedHosts ?? allowedHosts);
	const urlCheck = $derived(sanitizeAppUrl(address ?? activeEnv?.address, effectiveHosts));
	const displayVersion = $derived((version ?? activeEnv?.version ?? '').trim());
	const activeBadge = $derived(
		!urlCheck.ok && urlCheck.reason !== 'missing'
			? { state: 'error', label: 'Blocked' }
			: activeEnv
				? environmentBadge(activeEnv)
				: null
	);
</script>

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
		<hx-div class="bb-envs" role="group" aria-label="Environments">
			{#each environments as env (env.id)}
				{@const count = commentCountForEnvironment(env, openCommentsByEnvironment)}
				{@const badge = environmentBadge(env)}
				<hx-button
					type="button"
					class="bb-env"
					aria-pressed={activeEnv?.id === env.id}
					disabled={!onPickEnvironment || loading}
					data-env-id={env.id}
					onclick={() => onPickEnvironment?.(env.id)}
				>
					<hx-span class="bb-env-name">{env.name.trim() || env.id}</hx-span>
					<StatusLabel state={badge.state} label={badge.label} />
					{#if count > 0}
						<hx-span
							class="bb-count"
							aria-label={`${count} open ${count === 1 ? 'comment' : 'comments'}`}>{count}</hx-span
						>
					{/if}
				</hx-button>
			{/each}
		</hx-div>
		<hx-div class="bb-meta">
			<hx-div class="bb-address" class:bb-blocked={!urlCheck.ok && urlCheck.reason !== 'missing'}>
				{#if urlCheck.ok}
					<hx-span class="bb-proto" aria-hidden="true">HTTPS</hx-span>
					<hx-code class="bb-url">{urlCheck.display}</hx-code>
				{:else}
					<hx-span role={urlCheck.reason === 'missing' ? 'status' : 'alert'}
						>{describeUrlRejection(urlCheck.reason)}</hx-span
					>
				{/if}
			</hx-div>
			<hx-div class="bb-right">
				{#if activeBadge}<StatusLabel state={activeBadge.state} label={activeBadge.label} />{/if}
				<hx-span class="bb-version" data-field="version"
					>{displayVersion || 'Version unavailable'}</hx-span
				>
				<hx-button
					type="button"
					class="bb-reload"
					disabled={loading || !onReload || !activeEnv}
					onclick={() => onReload?.()}>{loading ? 'Loading…' : 'Load again'}</hx-button
				>
			</hx-div>
		</hx-div>
	{/if}
</hx-div>

<style>
	.bb-bar {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-10);
		padding: var(--hx-space-12);
		background: var(--hx-color-surface);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-xlarge);
		min-width: 0;
	}
	.bb-envs,
	.bb-meta,
	.bb-right {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8);
		min-width: 0;
	}
	.bb-meta {
		justify-content: space-between;
	}
	.bb-env,
	.bb-reload {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-8);
		min-height: 44px;
		padding: 0 var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.bb-env[aria-pressed='true'],
	.bb-reload {
		background: var(--hx-color-surface-raised);
	}
	.bb-env[aria-pressed='true'] {
		border-color: var(--hx-color-border-strong);
	}
	.bb-env:disabled,
	.bb-reload:disabled {
		opacity: var(--hx-opacity-dim);
		cursor: default;
	}
	.bb-env-name,
	.bb-address,
	.bb-url {
		overflow-wrap: anywhere;
		min-width: 0;
	}
	.bb-count {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 22px;
		height: 22px;
		padding: 0 var(--hx-space-6);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-warning);
		color: var(--hx-color-inverse-text);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-bold);
		font-variant-numeric: var(--hx-style-numeric-tabular);
	}
	.bb-address {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		flex: 1 1 240px;
		min-height: 44px;
		padding: var(--hx-space-8) var(--hx-space-12);
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		font-size: var(--hx-type-size-compact);
	}
	.bb-blocked {
		border-color: var(--hx-color-error-ink);
		color: var(--hx-color-error-ink);
	}
	.bb-proto {
		flex: none;
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-bold);
		color: var(--hx-color-success);
	}
	.bb-url {
		font-family: var(--hx-font-family-code);
		font-size: var(--hx-type-size-compact);
	}
	.bb-version {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
		font-variant-numeric: var(--hx-style-numeric-tabular);
		white-space: nowrap;
	}
	@media (max-width: 640px) {
		.bb-bar {
			padding: var(--hx-space-10);
		}
		.bb-right {
			width: 100%;
			justify-content: space-between;
		}
	}
</style>
