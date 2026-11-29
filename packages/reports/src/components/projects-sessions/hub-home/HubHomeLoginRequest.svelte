<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_4zse4xhkl7 -->
<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { slide } from 'svelte/transition';
	import { deviceSignInLabels } from '../../../../../../src/utils/projects-sessions/trackerDeviceSignIn';
	import { boardComputerName } from './hubHomeBoardText';
	import HubHomeApprovalLink from './HubHomeApprovalLink.svelte';
	import type { HomeLoginRequest } from './homeLoginRequests';

	let { login }: { login: HomeLoginRequest } = $props();
	const { request, node } = $derived(login);
	const motion = new MediaQuery('(prefers-reduced-motion: reduce)');
	let now = $state(Date.now());

	$effect(() => {
		const until = Date.parse(request.expiresAt);
		now = Date.now();
		if (until <= now) return;
		const timeout = setTimeout(() => (now = Date.now()), until - now);
		return () => clearTimeout(timeout);
	});
</script>

{#if now < Date.parse(request.expiresAt)}
	<hx-li
		class="login-request"
		data-harness-component="hub-home-login-request"
		out:slide|global={{ duration: motion.current ? 0 : 300 }}
	>
		<hx-div class="request-copy">
			<hx-strong>{deviceSignInLabels[request.provider]} sign-in</hx-strong>
			<hx-span class="computer">{boardComputerName(node)}</hx-span>
			{#if 'code' in request}<hx-code aria-label="One-time code">{request.code}</hx-code>{/if}
		</hx-div>
		<HubHomeApprovalLink {request} primary />
	</hx-li>
{/if}

<style>
	.login-request {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-8);
		padding: var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface-raised);
	}
	.request-copy {
		display: grid;
		gap: var(--hx-space-4);
	}
	.computer {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.request-copy :global(code) {
		user-select: all;
	}
</style>
