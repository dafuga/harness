<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_m2cmlu3aer -->
<script lang="ts">
	import { tick } from 'svelte';
	import Modal from '../../Modal.svelte';
	import type { HomeLiveOverview } from '$reports/lib/projects-sessions/hub-home/homeLive.types';
	import HubHomeLoginRequest from './HubHomeLoginRequest.svelte';
	import { homeLoginRequests } from './homeLoginRequests';
	import '$reports/lib/styles/home-scheme.css';

	let { live }: { live?: HomeLiveOverview } = $props();
	let now = $state(Date.now());
	let open = $state(false);
	let trigger = $state<HTMLButtonElement>();
	const hasWaiting = $derived(
		live?.machines.some(({ signIns }) => signIns?.some(({ state }) => state === 'waiting'))
	);
	const requests = $derived(homeLoginRequests(live, now, false));
	const label = $derived(`Login approvals (${requests.length})`);

	$effect(() => {
		if (!hasWaiting) return;
		now = Date.now();
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});

	function close() {
		open = false;
		void tick().then(() => trigger?.focus());
	}
</script>

{#if requests.length || open}
	<hx-div class="home-scheme login-indicators">
		{#if requests.length}
			<hx-div class="indicator-group" role="group" aria-label="Status indicators">
				<hx-button
					type="button"
					class="indicator"
					title="Login needed"
					aria-label={label}
					aria-haspopup="dialog"
					bind:this={trigger}
					onclick={() => (open = true)}
				>
					<hx-span class="dot" aria-hidden="true"></hx-span>
				</hx-button>
			</hx-div>
		{/if}
		<Modal {open} title="Login requests" variant="section" onClose={close}>
			{#if requests.length}
				<hx-ul class="login-list">
					{#each requests as login (login.request.id)}<HubHomeLoginRequest {login} />{/each}
				</hx-ul>
			{:else}<hx-p role="status">No pending login approvals.</hx-p>{/if}
		</Modal>
	</hx-div>
{/if}

<style>
	.indicator-group {
		display: flex;
		justify-content: flex-end;
		padding-inline: var(--hx-space-16);
		background: var(--hx-color-surface);
		border-block-end: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.indicator {
		display: grid;
		place-items: center;
		inline-size: 44px;
		block-size: 44px;
		border: 0;
		border-radius: var(--hx-radius-small);
		background: transparent;
		cursor: pointer;
	}
	.indicator:hover,
	.indicator:active {
		background: var(--hx-color-surface-raised);
	}
	.dot {
		display: block;
		inline-size: var(--hx-space-8);
		block-size: var(--hx-space-8);
		border-radius: 50%;
		background: var(--hx-color-warning);
	}
	.login-list {
		display: grid;
		gap: var(--hx-space-8);
		list-style: none;
		padding: 0;
		margin: 0;
	}
</style>
