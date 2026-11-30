<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_tryhe3q2pk -->
<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import {
		currentDeviceSignIn,
		deviceSignInLabels,
		trackerDeviceLoginIntentMs,
		trackerDeviceLoginProvider
	} from '../../../../../../src/utils/projects-sessions/trackerDeviceSignIn';
	import type {
		DeviceProviderStatus,
		DeviceSignInRecord
	} from '../../../../../../src/utils/projects-sessions/trackerDeviceSignIn.types';
	import HubHomeApprovalLink from './HubHomeApprovalLink.svelte';
	import { homeDeviceLogin } from './hubHomeDeviceLoginContext';

	let {
		node,
		signIns = [],
		inventory = [],
		offline = false
	}: {
		node: string;
		signIns?: DeviceSignInRecord[];
		inventory?: DeviceProviderStatus[];
		offline?: boolean;
	} = $props();
	const start = homeDeviceLogin()?.start;

	const statuses = {
		'signed-in': 'Signed in',
		missing: 'Sign-in needed',
		unavailable: 'CLI not installed',
		unknown: 'Status unavailable'
	};
	const states = {
		starting: 'Starting',
		waiting: 'Waiting',
		approved: 'Approved',
		expired: 'Expired',
		failed: 'Sign-in failed'
	};
	const requested = new SvelteMap<
		DeviceProviderStatus['provider'],
		{ until: number; failed: boolean }
	>();
	let now = $state(Date.now());
	const current = $derived(signIns.flatMap((entry) => currentDeviceSignIn(entry, now) ?? []));
	const rows = $derived(
		[
			...new Set([
				...inventory.map((entry) => entry.provider),
				...current.map((entry) => entry.provider)
			])
		].map((provider) => ({
			provider,
			entry: inventory.find((entry) => entry.provider === provider),
			attempt: current.find((entry) => entry.provider === provider)
		}))
	);

	$effect(() => {
		if (!signIns.length && !inventory.length) return;
		now = Date.now();
		const interval = setInterval(() => (now = Date.now()), 1_000);
		return () => clearInterval(interval);
	});

	function status(entry: DeviceProviderStatus) {
		const request = requested.get(entry.provider);
		if (offline || now - Date.parse(entry.checkedAt) > trackerDeviceLoginIntentMs)
			return { label: 'Status unavailable', canStart: false };
		if (request && request.until > now)
			return { label: request.failed ? 'Could not start' : 'Starting', canStart: request.failed };
		return { label: statuses[entry.status], canStart: entry.status === 'missing' };
	}

	async function requestLogin(entry: DeviceProviderStatus) {
		const provider = trackerDeviceLoginProvider.safeParse(entry.provider).data;
		if (!start || !provider || !status(entry).canStart) return;
		const until = Date.now() + trackerDeviceLoginIntentMs;
		requested.set(provider, { until, failed: false });
		const accepted = await start({
			id: crypto.randomUUID(),
			node,
			provider,
			expiresAt: new Date(until).toISOString()
		}).catch(() => false);
		if (!accepted) requested.set(provider, { until, failed: true });
	}
</script>

{#if rows.length}
	<hx-div class="sign-ins" data-harness-component="hub-home-computer-sign-ins">
		{#each rows as { provider, entry, attempt } (provider)}
			{@const reading = entry && status(entry)}
			<hx-div class="sign-in">
				<hx-div class="sign-in-label">
					<hx-strong>{deviceSignInLabels[provider]}</hx-strong>
					<hx-span role="status">{attempt ? states[attempt.state] : reading?.label}</hx-span>
					{#if attempt?.state === 'waiting' && 'code' in attempt}
						<hx-code aria-label="One-time code">{attempt.code}</hx-code>
					{/if}
				</hx-div>
				{#if attempt?.state === 'waiting'}
					<HubHomeApprovalLink request={attempt} />
				{:else if start && entry?.canStart && reading?.canStart && (!attempt || attempt.state === 'failed' || attempt.state === 'expired')}
					<hx-button
						type="button"
						class="sign-in-action"
						aria-label={`Log in to ${deviceSignInLabels[provider]}`}
						onclick={() => requestLogin(entry)}>Log in</hx-button
					>
				{/if}
			</hx-div>
		{/each}
	</hx-div>
{/if}

<style>
	.sign-ins {
		display: grid;
		gap: var(--hx-space-4);
		padding: var(--hx-space-8);
	}

	.sign-in {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		border-block-start: var(--hx-border-thin) solid var(--hx-color-border);
		font-size: var(--hx-type-size-compact);
	}

	.sign-in-label {
		display: grid;
		flex: 1 1 auto;
		min-width: 0;
		gap: var(--hx-space-4);
		padding-block: var(--hx-space-6);
	}

	.sign-in-label :global(span) {
		color: var(--hx-color-text-muted);
	}

	.sign-in-action {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		flex: none;
		cursor: pointer;
		padding-inline: var(--hx-space-8);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-small);
		color: var(--hx-color-text);
		text-decoration: none;
		background: transparent;
		font: inherit;
	}

	.sign-in-action:active {
		background: var(--hx-color-surface-raised);
	}

	.sign-in :global(code) {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
		user-select: all;
	}
</style>
