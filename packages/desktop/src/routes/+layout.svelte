<!-- @harness-tier layout -->
<!-- @harness-atoms ../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_f5w3bdi732 -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, setContext, type Snippet } from 'svelte';
	import { homeSnapshotCache } from '$reports/utils/projects-sessions/homeSnapshotCache';
	import NativeHomeShell from '../components/projects-sessions/NativeHomeShell.svelte';
	import AccountSignIn from '../components/accounts-access/AccountSignIn.svelte';
	import DeviceApprovalInbox from '../components/accounts-access/DeviceApprovalInbox.svelte';
	import type { NativeHostedStatus } from '../models/projects-sessions/ProjectContext.types';
	import { nativeAccountContext } from '../models/development-tooling/Environment.types';
	import type {
		Environment,
		EnvironmentHost,
		NativeAccountContext
	} from '../models/development-tooling/Environment.types';
	import { selectEnvironment } from '../lib/verification-evidence/select-environment/selectEnvironment';
	import '../lib/styles/workspace.css';
	import '../lib/styles/design.css';

	let { children }: { children: Snippet } = $props();
	let environment = $state.raw<Environment>();
	let required = $state(false);
	let status = $state.raw<NativeHostedStatus>();
	let busy = $state(false);
	let error = $state('');
	let approvalEnded = $state(false);
	let signingIn = false;
	let active = true;
	let turn = 0;
	let timer: ReturnType<typeof setTimeout>;
	const signedIn = $derived(status?.state === 'signed-in' && Boolean(status.actor?.id));

	function schedule() {
		clearTimeout(timer);
		if (!active || !required || approvalEnded) return;
		const delay =
			status?.state === 'pending'
				? (status.handoff?.interval ?? 2) * 1000
				: status?.state === 'waiting-for-approval' || status?.state === 'checking-device'
					? 2000
					: 30_000;
		timer = setTimeout(() => void refresh(), delay);
	}

	async function accept(answer: NativeHostedStatus, asked: number) {
		if (signingIn && answer.state === 'signed-in') {
			await goto(resolve('/'), { replaceState: true });
			if (!active || asked !== turn) return;
		}
		error =
			signingIn && status?.state === 'pending' && answer.state === 'signed-out'
				? 'Sign-in ended. Try again.'
				: '';
		const previous = status?.actor?.id;
		if (previous && previous !== answer.actor?.id) homeSnapshotCache.clear(previous);
		status = answer;
		if (answer.state === 'signed-in' || answer.state === 'signed-out') signingIn = false;
	}

	async function update(call: () => Promise<NativeHostedStatus>, action = false) {
		if (!active || (!action && busy)) return;
		const asked = ++turn;
		if (action) busy = true;
		try {
			const answer = await call();
			if (!active || asked !== turn) return;
			if (answer.approvalFailure) return showSignInFailure({ code: answer.approvalFailure });
			await accept(answer, asked);
		} catch (cause) {
			if (active && asked === turn) showSignInFailure(cause);
		} finally {
			if (active && asked === turn) {
				busy = false;
				schedule();
			}
		}
	}

	function showSignInFailure(cause: unknown) {
		const code = (cause as { code?: string } | null)?.code;
		approvalEnded = code === 'approval-denied' || code === 'approval-expired';
		if (approvalEnded) {
			status = { configured: status?.configured ?? true, state: 'signed-out' };
			signingIn = false;
		}
		if (code === 'approval-denied') error = 'Device approval was denied.';
		else if (code === 'approval-expired') error = 'Device approval expired.';
		else error = 'Could not confirm sign-in. Try again.';
	}

	function refresh() {
		if (approvalEnded) return;
		const check = environment?.bridge?.hostedStatus;
		if (check) return update(check);
		if (required) status = { configured: false, state: 'signed-out' };
	}

	function connect(google: boolean) {
		const connect = environment?.bridge?.connectHosted;
		if (!connect || busy) return;
		signingIn = true;
		error = '';
		return update(() => connect({ google }), true);
	}

	function signOut() {
		const leave = environment?.bridge?.disconnectHosted;
		if (!leave) return;
		const account = status?.actor?.id;
		if (account) homeSnapshotCache.clear(account);
		signingIn = false;
		approvalEnded = false;
		status = { configured: status?.configured ?? true, state: 'signed-out' };
		error = '';
		return update(leave, true);
	}

	setContext<NativeAccountContext>(nativeAccountContext, {
		get environment() {
			return environment;
		},
		get signedIn() {
			return signedIn;
		},
		get accountName() {
			return status?.actor?.name;
		},
		get accountId() {
			return signedIn ? status?.actor?.id : undefined;
		},
		signOut
	});

	onMount(() => {
		const selected = selectEnvironment(window as unknown as EnvironmentHost);
		environment = selected;
		document.documentElement.dataset.environment = selected.kind;
		required =
			selected.kind === 'capacitor' ||
			(selected.kind === 'electron' &&
				(location.protocol === 'harness:' || Boolean(selected.bridge?.hostedStatus)));
		if (!required) return;
		void refresh();
		const wake = () => void refresh();
		const off = selected.bridge?.onCacheStatus?.(({ status }) => {
			if (status === 'denied') wake();
		});
		window.addEventListener('focus', wake);
		window.addEventListener('online', wake);
		return () => {
			active = false;
			clearTimeout(timer);
			off?.();
			window.removeEventListener('focus', wake);
			window.removeEventListener('online', wake);
		};
	});
</script>

{#if environment && (!required || signedIn)}
	{#key status?.actor?.id}
		{#if signedIn && environment.deviceApproval}
			<DeviceApprovalInbox request={environment.deviceApproval} />
		{/if}
		<NativeHomeShell {environment}>{@render children()}</NativeHomeShell>
	{/key}
{:else if environment}
	<AccountSignIn
		{status}
		{error}
		{busy}
		{approvalEnded}
		{connect}
		cancel={signOut}
		retry={refresh}
	/>
{:else}
	<hx-main aria-busy="true" aria-label="Loading Harness"></hx-main>
{/if}
