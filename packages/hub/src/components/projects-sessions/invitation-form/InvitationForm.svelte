<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_fawmjo2keq -->
<script lang="ts">
	import { formatTime } from '$reports/helpers/strings/formatTime';
	import type { Invitation } from 'collaboration';
	import { browserContext } from '../../../utils/development-tooling/browserContext';
	import { invitationLink } from './browserProjects';
	import HubInviteDialogCreateInvitationFooter from '../../planning-collaboration/HubInviteDialogCreateInvitationFooter.svelte';
	import HubInviteDialogEmailField from '../../planning-collaboration/HubInviteDialogEmailField.svelte';
	import HubInviteDialogRoleSelector from '../../planning-collaboration/HubInviteDialogRoleSelector.svelte';
	let { projectId }: { projectId: string } = $props();
	const { projects } = browserContext();
	let email = $state('');
	/** Stable role IDs are persisted; the display copy below is never sent to the server. */
	let role = $state<'writer' | 'commenter' | 'viewer'>('commenter');
	let roleOpen = $state(false);
	const roleOptions = [
		{ value: 'writer', text: 'Write · read, comment and ask AI' },
		{ value: 'commenter', text: 'Comment · read and leave comments' },
		{ value: 'viewer', text: 'Read · browse only' }
	];
	const roleText = $derived(roleOptions.find((option) => option.value === role)?.text ?? '');
	const roleRows = $derived(
		roleOptions.map((option) => ({ ...option, selected: option.value === role }))
	);
	function roleFrom(value: string): 'writer' | 'commenter' | 'viewer' {
		return value === 'viewer' ? 'viewer' : value === 'writer' ? 'writer' : 'commenter';
	}
	function chooseRole(value: string) {
		role = roleFrom(value);
		roleOpen = false;
	}
	let invitation = $state<Invitation | null>(null);
	let error = $state('');
	let copied = $state('');
	let saving = $state(false);
	const link = $derived(invitation ? invitationLink(location.origin, invitation) : '');
	async function invite() {
		if (saving || !email.trim()) return;
		saving = true;
		error = '';
		copied = '';
		try {
			const input = {
				email: email.trim(),
				role: roleFrom(role)
			};
			invitation = await projects.invite(
				projectId,
				input as { email: string; role: 'viewer' | 'commenter' | 'writer' }
			);
		} catch (cause) {
			invitation = null;
			error = String(cause);
		} finally {
			saving = false;
		}
	}
	async function copy(what: string, value: string) {
		try {
			await navigator.clipboard.writeText(value);
			copied = `${what} copied.`;
		} catch {
			copied = `Select the ${what.toLowerCase()} and copy it yourself.`;
		}
	}
</script>

<hx-div class="invitation">
	<hx-form
		class="hub-form"
		onsubmit={(event) => {
			event.preventDefault();
			void invite();
		}}
	>
		<HubInviteDialogEmailField
			label="Email"
			marker="*"
			required={true}
			value={email}
			onvalueinput={(value) => (email = value)}
		/>
		<HubInviteDialogRoleSelector
			label="Role"
			{roleText}
			expanded={roleOpen}
			listboxId="hub-invite-role-listbox"
			rows={roleRows}
			ontoggle={() => (roleOpen = !roleOpen)}
			onselect={chooseRole}
		/>
		<HubInviteDialogCreateInvitationFooter
			label="Create invitation"
			type="submit"
			disabled={saving || !email.trim()}
		/>
		{#if error}<hx-p class="error" role="alert">{error}</hx-p>{/if}
	</hx-form>
	{#if invitation}<hx-div class="hub-form invitation-result">
			<hx-p>
				Harness sends no email. Give the link and the code to the person yourself, by separate ways.
				The code is shown only now and works once, until {formatTime(
					invitation.expiresAt,
					invitation.expiresAt,
					'full'
				)}, for the Google account with this email address.
			</hx-p>
			<hx-div class="copy-row">
				<hx-label>Invitation link<hx-input readonly value={link} /></hx-label><hx-button
					type="button"
					onclick={() => void copy('Link', link)}>Copy link</hx-button
				>
			</hx-div>
			<hx-div class="copy-row">
				<hx-label>Invitation code<hx-input readonly value={invitation.code} /></hx-label><hx-button
					type="button"
					onclick={() => void copy('Code', invitation?.code ?? '')}>Copy code</hx-button
				>
			</hx-div>
			{#if copied}<hx-p class="muted" role="status">{copied}</hx-p>{/if}
		</hx-div>{/if}
</hx-div>

<style>
	.invitation .hub-form {
		max-width: none;
	}
</style>
