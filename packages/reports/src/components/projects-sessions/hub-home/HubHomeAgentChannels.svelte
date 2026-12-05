<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_r2sjvys6qd -->
<script lang="ts">
	import { tick } from 'svelte';
	import Modal from '$reports/components/Modal.svelte';
	import Select from '$reports/components/shared-primitives/Select.svelte';
	import Pill from '$reports/components/explorer-ui/explorer-kit/Pill.svelte';
	import { changeAgentChannel, readAgentChannels } from './agentChannelSetup';
	import type { AgentChannelChoice, AgentChannelChoices } from './agentChannelSetup.types';

	let { agentId, name }: { agentId: string; name: string } = $props();
	let shown = $state(false);
	let trigger: HTMLButtonElement | undefined;
	async function close() {
		shown = false;
		await tick();
		trigger?.focus();
	}
	function open() {
		choices = undefined;
		status = '';
		error = '';
		platform = '';
		installation = '';
		roomId = '';
		shown = true;
	}
	let choices = $state<AgentChannelChoices>();
	let status = $state('');
	let error = $state('');
	let busy = $state(false);
	let platform = $state('');
	let installation = $state('');
	let roomId = $state('');
	const connected = $derived(choices?.rooms.filter((room) => room.state === 'connected') ?? []);
	const available = $derived(
		choices?.rooms.filter((room) => room.state === 'available' && room.platform === platform) ?? []
	);
	const installations = $derived([...new Set(available.map((room) => room.installation))]);
	const rooms = $derived(available.filter((room) => room.installation === installation));
	const picked = $derived(rooms.find((room) => room.id === roomId));

	$effect(() => {
		if (!shown) return;
		const id = agentId;
		const request = new AbortController();
		void readAgentChannels(id, request.signal).then(
			(value) => {
				if (!request.signal.aborted) choices = value;
			},
			() => {
				if (!request.signal.aborted) error = 'Channel setup is unavailable.';
			}
		);
		return () => request.abort();
	});

	$effect(() => {
		if (platform) {
			installation = '';
			roomId = '';
		}
	});

	$effect(() => {
		if (installation) roomId = '';
	});

	async function update(room: AgentChannelChoice, connect: boolean) {
		busy = true;
		status = '';
		error = '';
		try {
			choices = await changeAgentChannel(agentId, room, connect);
			installation = '';
			roomId = '';
			status = connect ? `Connected to ${room.name}.` : `Disconnected from ${room.name}.`;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Unable to update the channel.';
		} finally {
			busy = false;
		}
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (picked && !busy) void update(picked, true);
	}
</script>

<hx-button
	type="button"
	class="po-action"
	aria-haspopup="dialog"
	disabled={busy}
	bind:this={trigger}
	onclick={open}
>
	Add to channel
</hx-button>
<Modal open={shown} title="Add to channel" summary={name} variant="section" onClose={close}>
	<hx-section class="hh-group" aria-label="Agent channels">
		{#if choices?.mock}<hx-div><Pill tone="po-state">MOCK</Pill></hx-div>{/if}
		{#if !choices && !error}<hx-p role="status" class="po-sessions">Loading channels…</hx-p>{/if}
		{#if choices}
			<hx-form class="hh-group" onsubmit={submit}>
				<hx-div class="hh-quick">
					<Select label="Platform" bind:value={platform} disabled={busy}>
						<hx-option value="">Choose platform</hx-option>
						<hx-option value="slack">Slack</hx-option>
						<hx-option value="telegram">Telegram</hx-option>
						<hx-option value="messenger">Messenger</hx-option>
					</Select>
					{#if installations.length}
						{#key platform}
							<Select
								label={platform === 'slack' ? 'Workspace' : 'Bot'}
								bind:value={installation}
								disabled={busy || !installations.length}
							>
								<hx-option value=""
									>{platform === 'slack' ? 'Choose workspace' : 'Choose bot'}</hx-option
								>
								{#each installations as option (option)}<hx-option value={option}
										>{option}</hx-option
									>{/each}
							</Select>
						{/key}
						{#key platform + installation}
							<Select
								label={platform === 'slack' ? 'Channel' : 'Group'}
								bind:value={roomId}
								disabled={busy || !rooms.length}
							>
								<hx-option value=""
									>{platform === 'slack' ? 'Choose channel' : 'Choose group'}</hx-option
								>
								{#each rooms as room (room.id)}<hx-option value={room.id}>{room.name}</hx-option
									>{/each}
							</Select>
						{/key}
					{/if}
				</hx-div>
				{#if platform === 'messenger'}
					<hx-p class="po-sessions" role="note"
						>Messenger supports individual chats with a Facebook Page. Personal groups are
						unavailable.</hx-p
					>
				{:else if platform && !installations.length}
					<hx-p class="po-sessions">No rooms are available on this platform.</hx-p>
				{:else}
					<hx-div
						><hx-button type="submit" class="po-action hh-primary" disabled={busy || !picked}
							>Connect</hx-button
						></hx-div
					>
				{/if}
			</hx-form>
			<hx-h3 class="po-band-title">Connected rooms</hx-h3>
			{#if connected.length}
				<hx-ul class="po-items">
					{#each connected as room (room.id)}
						<hx-li class="po-item">
							<hx-div class="po-item-open">
								<hx-div class="po-item-text">
									<hx-span class="po-item-title">{room.name}</hx-span>
									<hx-span class="po-item-meta">{room.installation}</hx-span>
								</hx-div>
								<hx-button
									class="po-action"
									type="button"
									disabled={busy}
									aria-label={`Disconnect ${room.name}`}
									onclick={() => update(room, false)}>Disconnect</hx-button
								>
							</hx-div>
						</hx-li>
					{/each}
				</hx-ul>
			{:else}
				<hx-p class="po-sessions">No rooms connected.</hx-p>
			{/if}
		{/if}
		{#if status}<hx-p role="status" class="po-sessions">{status}</hx-p>{/if}
		{#if error}<hx-p role="alert" class="po-sessions">{error}</hx-p>{/if}
	</hx-section>
</Modal>
