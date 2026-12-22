<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import SignInPage from '../../accounts-access/SignInPage.svelte';
	/** One device's request as the person sees it. It reads and sends nothing itself. */
	let {
		request,
		framed = false,
		done = false,
		device = '',
		scope = '',
		email = '',
		code = $bindable(''),
		error = '',
		ready = false,
		busy = false,
		approve,
		refuse
	}: {
		request:
			| 'reading'
			| 'pending'
			| 'approved'
			| 'refused'
			| 'expired'
			| 'cancelled'
			| 'unavailable';
		framed?: boolean;
		done?: boolean;
		device?: string;
		scope?: string;
		email?: string;
		code?: string;
		error?: string;
		ready?: boolean;
		busy?: boolean;
		approve: () => void;
		refuse: () => void;
	} = $props();
	const card = $derived.by(() => {
		if (framed)
			return ['Connect this device', 'Open this page in its own browser tab to approve a device.'];
		if (done)
			return [
				'Connected',
				`${device || 'Your device'} can now open your tasks. Signing out here also disconnects it.`
			];
		switch (request) {
			case 'reading':
				return ['Connect this device', 'Reading the request…'];
			case 'unavailable':
				return [
					'Connect this device',
					'Could not read the request. Reopen the link from your device to try again.'
				];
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
					`It is running the Harness app and asks to open ${scope} as ${email}.`
				];
		}
	});
	const asking = $derived(!framed && !done && request === 'pending');
	const settled = $derived(!framed && request !== 'reading' && !asking);
</script>

<SignInPage title={card[0]} lede={card[1]}>
	{#if asking}
		{#if device}<hx-p class="note">The device gave itself this name.</hx-p>{/if}
		<hx-form
			class="approve"
			onsubmit={(event) => {
				event.preventDefault();
				approve();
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
				<hx-button class="no" type="button" disabled={busy} onclick={() => refuse()}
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
	{:else if settled}
		<hx-a class="go" href={resolve('/')}>Open Harness Hub</hx-a>
	{/if}
</SignInPage>
