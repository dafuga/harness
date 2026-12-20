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

<hx-div class="bb-bar" data-part="BrowserBar" data-harness-component="browser-bar" role="region" aria-label="Browser bar">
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
		gap: 10px;
		padding: 12px;
		background: var(--oh-card, #212121);
		border: 1px solid var(--oh-line, #31312e);
		border-radius: 16px;
		min-width: 0;
	}
	.bb-envs,
	.bb-meta,
	.bb-right {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	.bb-meta {
		justify-content: space-between;
	}
	.bb-env,
	.bb-reload {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 0 12px;
		border: 1px solid var(--oh-line, #31312e);
		border-radius: 99px;
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}
	.bb-env[aria-pressed='true'],
	.bb-reload {
		background: var(--oh-line, #31312e);
	}
	.bb-env[aria-pressed='true'] {
		border-color: var(--oh-muted, #a3a19a);
	}
	.bb-env:disabled,
	.bb-reload:disabled {
		opacity: 0.6;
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
		padding: 0 6px;
		border-radius: 99px;
		background: var(--oh-warn, #f3ad41);
		color: #191919;
		font-size: 12px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.bb-address {
		display: flex;
		align-items: center;
		gap: 8px;
		flex: 1 1 240px;
		min-height: 44px;
		padding: 8px 12px;
		border-radius: 12px;
		border: 1px solid var(--oh-line, #31312e);
		font-size: 13px;
	}
	.bb-blocked {
		border-color: var(--err, #ff7a80);
		color: var(--err, #ff7a80);
	}
	.bb-proto {
		flex: none;
		font-size: 11px;
		font-weight: 700;
		color: var(--oh-ok, #34d399);
	}
	.bb-url {
		font-family: var(--hx-font-mono, ui-monospace, monospace);
		font-size: 12.5px;
	}
	.bb-version {
		color: var(--oh-muted, #a3a19a);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	@media (max-width: 640px) {
		.bb-bar {
			padding: 10px;
		}
		.bb-right {
			width: 100%;
			justify-content: space-between;
		}
	}
</style>
