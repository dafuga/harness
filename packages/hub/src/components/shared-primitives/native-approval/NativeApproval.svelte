<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_xj7a4ijomv -->
<script lang="ts">
	import { deviceApproval } from '../../../lib/factories/signInView';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { browserAuth } from '../../../utils/accounts-access/browserAuth';
	import { browserContext } from '../../../utils/development-tooling/browserContext';
	import { nativeScope } from './nativeScope';
	import type { ApiFailure } from '../../../utils/browserApi';
	import SignInPage from '../../accounts-access/SignInPage.svelte';
	let { handoffId }: { handoffId: string } = $props();
	const { api, projects, session } = browserContext();
	const auth = browserAuth(api);
	let request = $state<
		'reading' | 'pending' | 'approved' | 'refused' | 'expired' | 'cancelled' | 'unavailable'
	>('reading');
	let scope = $state('');
	/** An approval for one project is never described as all of the person's work. */
	let oneProject = $state(false);
	let device = $state('');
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
			oneProject = asked.resource !== 'projects';
			scope = await nativeScope(asked.resource, projects);
			// Without a name the page still asks; the name is only a label.
			if (asked.status === 'pending')
				device = await auth.nativeDeviceName(handoffId).then(
					(named) => named.deviceName ?? '',
					() => ''
				);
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
	async function refuse() {
		if (busy || framed || done) return;
		busy = true;
		error = '';
		try {
			await auth.nativeRefuse(handoffId);
			request = 'refused';
		} catch (cause) {
			error = (cause as Partial<ApiFailure>).message ?? String(cause);
		} finally {
			busy = false;
		}
	}
	const ready = $derived(
		request === 'pending' && deviceApproval(request, code, busy || framed || done) !== null
	);
	const card = $derived.by(() => {
		if (framed)
			return ['Connect this device', 'Open this page in its own browser tab to approve a device.'];
		if (done)
			return [
				'Connected',
				`${device || 'Your device'} can now open ${oneProject ? scope : 'your tasks'}. Signing out here also disconnects it.`
			];
		switch (request) {
			case 'reading':
				return ['Harness Hub', 'Checking this device…'];
			case 'unavailable':
				return ['Sign-in could not load', 'Check your connection and try again.'];
			case 'approved':
				return ['Connected', 'This request was already approved. Nothing more is needed here.'];
			case 'refused':
				return [
					'Not connected',
					'You refused it. Nothing was connected and the code no longer works.'
				];
			case 'expired':
				return [
					'The code has expired',
					'A code works once, for 5 minutes. Start again on the other device.'
				];
			case 'cancelled':
				return ['Wrong three times', 'This request is cancelled. Start again on the other device.'];
			default:
				return [
					`Connect ${device || 'this device'}?`,
					`It is running the Harness app and asks to open ${scope} as ${session.actor?.email}.`
				];
		}
	});
	const asking = $derived(!framed && !done && request === 'pending');
	const checking = $derived(!framed && request === 'reading');
	const unavailable = $derived(!framed && request === 'unavailable');
	const settled = $derived(!framed && !checking && !unavailable && !asking);
</script>

<hx-div class:checking role={checking ? 'status' : undefined} aria-busy={checking}>
	<SignInPage
		standalone
		title={card[0]}
		lede={card[1]}
		footnote=""
		logo={checking || unavailable ? 60 : 44}
	>
		{#if asking}
			{#if device}<hx-p class="note">The device gave itself this name.</hx-p>{/if}
			<hx-form
				class="approve"
				onsubmit={(event) => {
					event.preventDefault();
					void approve();
				}}
			>
				<hx-label
					>Type the code it shows<hx-input
						class="code"
						placeholder="XXXX-XXXX"
						bind:value={code}
						required
						autocomplete="one-time-code"
						autocapitalize="characters"
						spellcheck="false"
					/></hx-label
				>
				{#if error}<hx-p class="note bad" role="alert">{error}</hx-p>{/if}
				<hx-p class="note"
					>Only approve a device that is in front of you. Never type a code that someone sent you.</hx-p
				>
				<hx-div class="row">
					<hx-button class="go" type="submit" disabled={!ready}>Approve</hx-button>
					<hx-button class="no" type="button" disabled={busy} onclick={() => void refuse()}
						>Refuse</hx-button
					>
				</hx-div>
			</hx-form>
			<hx-details>
				<hx-summary>What this allows</hx-summary>
				<hx-p class="note">
					Your project role controls access: readers can view, commenters can also comment, and
					writers can ask agents to make changes.
				</hx-p>
			</hx-details>
		{:else if unavailable}
			<hx-button type="button" class="go" onclick={() => location.reload()}>Try again</hx-button>
		{:else if settled}
			<hx-a class="go" href={resolve('/')}>Open Harness Hub</hx-a>
		{/if}
	</SignInPage>
</hx-div>

<style>
	.checking :global(.lede) {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		font-weight: var(--hx-style-weight-medium);
	}
	.checking :global(.lede)::before {
		content: '';
		width: var(--hx-space-14);
		height: var(--hx-space-14);
		border: var(--hx-border-medium) solid var(--hx-color-border-strong);
		border-top-color: var(--hx-color-hub-info);
		border-radius: var(--hx-radius-round);
	}
	@media (prefers-reduced-motion: no-preference) {
		.checking :global(.lede)::before {
			animation: turn var(--hx-motion-spin) var(--hx-motion-linear) infinite;
		}
	}
	@keyframes turn {
		to {
			transform: rotate(1turn);
		}
	}
	.approve {
		margin: var(--hx-space-3) 0 0;
		display: grid;
		justify-items: center;
		gap: var(--hx-space-14);
		width: 100%;
	}
	.approve :global(label) {
		display: grid;
		justify-items: center;
		gap: var(--hx-space-6);
		width: 100%;
		font-size: var(--hx-type-size-compact-plus);
		color: var(--hx-color-hub-text-supporting);
		font-weight: var(--hx-style-weight-semibold);
	}
	.code {
		box-sizing: border-box;
		width: min(100%, 360px);
		min-height: calc(var(--hx-space-44) + var(--hx-space-14));
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-hub-inset);
		color: var(--hx-color-text);
		text-align: center;
		text-transform: uppercase;
		font-family: var(--hx-font-family-code);
		font-size: var(--hx-type-size-page-title);
		letter-spacing: var(--hx-style-tracking-caps);
	}
	.note {
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact-plus);
		line-height: var(--hx-style-leading-normal);
	}
	:global([data-part='SignInPage'] summary) {
		margin-bottom: var(--hx-space-3);
		font-weight: var(--hx-style-weight-regular);
		cursor: pointer;
	}
	.bad {
		color: var(--hx-color-hub-error);
	}
	.row {
		display: flex;
		gap: var(--hx-space-8);
		justify-content: center;
	}
	.go,
	.no {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: var(--hx-space-36);
		padding: 0 var(--hx-space-15);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-hub-bubble);
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-compact-plus);
		font-weight: var(--hx-style-weight-semibold);
		text-decoration: none;
		cursor: pointer;
	}
	.go {
		border-color: var(--hx-color-hub-gold);
		background: var(--hx-color-hub-gold);
		color: var(--hx-color-hub-on-gold);
	}
	.go:disabled {
		opacity: var(--hx-opacity-disabled);
		cursor: default;
	}
	@media (max-width: 600px) {
		.go,
		.no {
			min-height: var(--hx-space-42);
		}
	}
</style>
