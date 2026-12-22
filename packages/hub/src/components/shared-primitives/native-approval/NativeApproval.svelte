<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_xj7a4ijomv -->
<script lang="ts">
	import { deviceApproval } from '../../../lib/factories/signInView';
	import { onMount } from 'svelte';
	import { browserAuth } from '../../../utils/accounts-access/browserAuth';
	import { browserContext } from '../../../utils/development-tooling/browserContext';
	import { nativeScope } from './nativeScope';
	import type { ApiFailure } from '../../../utils/browserApi';
	let { handoffId }: { handoffId: string } = $props();
	const { api, projects, session } = browserContext();
	const auth = browserAuth(api);
	let request = $state<
		'reading' | 'pending' | 'approved' | 'expired' | 'cancelled' | 'unavailable'
	>('reading');
	let scope = $state('');
	let code = $state('');
	let error = $state('');
	let busy = $state(false);
	let done = $state(false);
	/** Inside a frame a person cannot see what they approve, so nothing is offered there. */
	const framed = window.top !== window.self;
	/** What is asked for is read and named before anything can be approved. */
	onMount(async () => {
		try {
			const asked = await auth.nativeRequest(handoffId);
			scope = await nativeScope(asked.resource, projects);
			request = asked.status;
		} catch {
			request = 'unavailable';
		}
	});
	/** The code is typed here and sent in a body. It is never part of an address. */
	async function approve() {
		const approvedCode = deviceApproval(request, code, busy || framed || done);
		if (!approvedCode) return;
		busy = true;
		error = '';
		try {
			await auth.nativeApprove(handoffId, approvedCode);
			done = true;
			code = '';
		} catch (cause) {
			const failed = cause as Partial<ApiFailure>;
			error = failed.message ?? String(cause);
			// Three wrong codes end the request, so there is no field left to type in.
			if (failed.code === 'code-cancelled') request = 'cancelled';
		} finally {
			busy = false;
		}
	}
</script>

<hx-section class="hub-card gate-card">
	{#if framed}<hx-p>Open this page in its own browser tab to approve a device.</hx-p>
	{:else if done}<hx-p role="status">
			<hx-strong>Approved.</hx-strong> Return to your Harness device; it connects within a few seconds.
			Signing out here also disconnects it.
		</hx-p>{:else if request === 'reading'}<hx-p class="muted">Reading the request…</hx-p>
	{:else if request === 'unavailable'}<hx-p role="alert"
			>Could not read the request. Reopen the link from your device to try again.</hx-p
		>{:else if request === 'expired'}<hx-p>
			<hx-strong>This request has expired.</hx-strong> Start again on your Harness device to get a new
			code.
		</hx-p>
	{:else if request === 'cancelled'}<hx-p role="alert">{error}</hx-p>
	{:else if request === 'approved'}<hx-p>
			<hx-strong>This request was already approved.</hx-strong> Nothing more is needed here.
		</hx-p>
	{:else}<hx-p class="muted">
			It can open <hx-strong>{scope}</hx-strong> as {session.actor?.email}.
		</hx-p>
		<hx-details>
			<hx-summary>What this allows</hx-summary>
			<hx-p>
				Your project role controls access: readers can view, commenters can also comment, and
				writers can ask agents to make changes.
			</hx-p>
		</hx-details>
		<hx-p>
			Approve only what you started yourself on your own Harness device just now. Never type a code
			that someone sent you.
		</hx-p>
		<hx-form
			class="hub-form"
			onsubmit={(event) => {
				event.preventDefault();
				void approve();
			}}
		>
			<hx-label
				>Code shown on your Harness device<hx-input
					class="code-field"
					placeholder="ABCD-EFGH"
					bind:value={code}
					required
					autocomplete="one-time-code"
					autocapitalize="characters"
					spellcheck="false"
				/></hx-label
			>
			<hx-button class="primary" disabled={!deviceApproval(request, code, busy || framed || done)}
				>Approve this device</hx-button
			>
			{#if error}<hx-p class="error" role="alert">{error}</hx-p>{/if}
		</hx-form>{/if}
</hx-section>
