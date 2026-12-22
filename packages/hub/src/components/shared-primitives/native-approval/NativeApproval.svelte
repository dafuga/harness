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
	import DeviceRequestCard from './DeviceRequestCard.svelte';
	let { handoffId }: { handoffId: string } = $props();
	const { api, projects, session } = browserContext();
	const auth = browserAuth(api);
	let request = $state<
		'reading' | 'pending' | 'approved' | 'refused' | 'expired' | 'cancelled' | 'unavailable'
	>('reading');
	let scope = $state('');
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
</script>

<DeviceRequestCard
	{request}
	{framed}
	{done}
	{device}
	{scope}
	email={session.actor?.email}
	bind:code
	{error}
	{ready}
	{busy}
	approve={() => void approve()}
	refuse={() => void refuse()}
/>
