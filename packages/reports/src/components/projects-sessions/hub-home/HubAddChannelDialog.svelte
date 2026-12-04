<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_zehdp4xipu -->
<script lang="ts" module>
	import {
		type AddAgentChannelInput,
		type AvailableChannelOption,
		type ChannelBehavior,
		type ChannelDraft,
		type ChannelPlatform
	} from './personalAgents.types';
	import { CHANNEL_PLATFORM_LABELS } from './personalAgents.labels';

	export const PLATFORM_ORDER: readonly ChannelPlatform[] = ['slack', 'telegram', 'messenger'];
	export const DEFAULT_PLATFORM: ChannelPlatform = 'telegram';
	export const DEFAULT_BEHAVIOR: ChannelBehavior = 'mention-only';
	export const POSTS_AS_AGENT =
		'It posts as the agent, never as you. Your own messages still use a Send card.';

	export const BEHAVIOR_OPTIONS: readonly {
		value: ChannelBehavior;
		label: string;
		note: string;
	}[] = [
		{ value: 'mention-only', label: 'Answers when mentioned', note: 'Recommended' },
		{ value: 'read-along', label: 'Reads along and answers', note: 'When it can help' }
	];

	/** The groups of one platform whose name matches the search, in the order they were given. */
	export function channelsFor(
		channels: readonly AvailableChannelOption[],
		platform: ChannelPlatform,
		query: string
	): AvailableChannelOption[] {
		const needle = query.trim().toLowerCase();
		return channels.filter(
			(channel) => channel.platform === platform && channel.name.toLowerCase().includes(needle)
		);
	}

	export const listLabel = (platform: ChannelPlatform): string =>
		platform === 'slack' ? 'Channels you are in' : 'Groups you are in';

	/** Adds the agent to a group it is not in yet. Resolves to false, and calls nothing, otherwise. */
	export async function submitAddChannel(
		draft: ChannelDraft,
		channels: readonly AvailableChannelOption[],
		onSubmit: (input: AddAgentChannelInput) => Promise<void>
	): Promise<boolean> {
		const chosen = channels.find((channel) => channel.id === draft.channelId);
		if (!chosen || chosen.joined) return false;
		await onSubmit({ channelId: chosen.id, platform: chosen.platform, behavior: draft.behavior });
		return true;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	let {
		open,
		agentName,
		availableChannels,
		onSubmit,
		onClose
	}: {
		open: boolean;
		agentName: string;
		availableChannels: readonly AvailableChannelOption[];
		onSubmit: (input: AddAgentChannelInput) => Promise<void>;
		onClose: () => void;
	} = $props();

	let draft = $state<ChannelDraft>({
		platform: DEFAULT_PLATFORM,
		channelId: null,
		behavior: DEFAULT_BEHAVIOR
	});
	let query = $state('');
	let busy = $state(false);
	let failed = $state(false);
	let dialog = $state<HTMLDialogElement>();
	const shown = $derived(channelsFor(availableChannels, draft.platform, query));
	const chosen = $derived(availableChannels.find((channel) => channel.id === draft.channelId));
	const canSubmit = $derived(!!chosen && !chosen.joined && !busy);

	function reset() {
		draft = { platform: DEFAULT_PLATFORM, channelId: null, behavior: DEFAULT_BEHAVIOR };
		query = '';
		failed = false;
	}

	$effect(() => {
		const isOpen = open;
		if (!dialog) return;
		if (isOpen && !dialog.open) {
			untrack(reset);
			dialog.showModal();
		} else if (!isOpen && dialog.open) {
			dialog.close();
		}
	});

	function handleClose() {
		if (open) onClose();
	}

	function pickPlatform(platform: ChannelPlatform) {
		draft.platform = platform;
		draft.channelId = null;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		failed = false;
		try {
			await submitAddChannel(draft, availableChannels, onSubmit);
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
</script>

<hx-dialog
	bind:this={dialog}
	class="pa-dialog"
	aria-labelledby="pa-add-channel-title"
	onclose={handleClose}
>
	{#if open}
		<hx-form class="pa-dialog-body" onsubmit={submit}>
			<hx-div class="pa-dialog-head">
				<hx-h2 class="pa-dialog-title" id="pa-add-channel-title">Add {agentName} to a channel</hx-h2
				>
				<hx-button type="button" class="pa-icon-btn" aria-label="Close" onclick={onClose}
					>&times;</hx-button
				>
			</hx-div>

			<hx-div class="pa-field">
				<hx-span class="pa-label" id="pa-where-label">Where</hx-span>
				<hx-div class="pa-options" role="radiogroup" aria-labelledby="pa-where-label">
					{#each PLATFORM_ORDER as platform (platform)}
						<hx-button
							type="button"
							role="radio"
							class="pa-option"
							aria-checked={draft.platform === platform}
							onclick={() => pickPlatform(platform)}>{CHANNEL_PLATFORM_LABELS[platform]}</hx-button
						>
					{/each}
				</hx-div>
			</hx-div>

			<hx-div class="pa-field">
				<hx-label class="pa-label">
					<hx-span>{listLabel(draft.platform)}</hx-span>
					<hx-input type="search" placeholder="Search" bind:value={query} />
				</hx-label>
				<hx-div class="pa-group-list" role="radiogroup" aria-label={listLabel(draft.platform)}>
					{#each shown as channel (channel.id)}
						<hx-button
							type="button"
							role="radio"
							class="pa-group-row"
							aria-checked={draft.channelId === channel.id}
							disabled={channel.joined}
							onclick={() => (draft.channelId = channel.id)}
						>
							<hx-span class="pa-option-title">{channel.name}</hx-span>
							<hx-span class="pa-option-note"
								>{channel.joined ? 'Already in this group' : channel.detail}</hx-span
							>
						</hx-button>
					{:else}
						<hx-p class="pa-note">No matching groups.</hx-p>
					{/each}
				</hx-div>
			</hx-div>

			<hx-div class="pa-field">
				<hx-span class="pa-label" id="pa-behavior-label">In the group it</hx-span>
				<hx-div
					class="pa-options pa-options-wide"
					role="radiogroup"
					aria-labelledby="pa-behavior-label"
				>
					{#each BEHAVIOR_OPTIONS as option (option.value)}
						<hx-button
							type="button"
							role="radio"
							class="pa-option pa-option-wide"
							aria-checked={draft.behavior === option.value}
							onclick={() => (draft.behavior = option.value)}
						>
							<hx-span class="pa-option-title">{option.label}</hx-span>
							<hx-span class="pa-option-note">{option.note}</hx-span>
						</hx-button>
					{/each}
				</hx-div>
			</hx-div>

			<hx-p class="pa-note">{POSTS_AS_AGENT}</hx-p>
			{#if failed}
				<hx-p class="pa-error" role="alert">The agent could not be added. Try again.</hx-p>
			{/if}

			<hx-div class="pa-dialog-foot">
				<hx-button type="button" class="pa-btn" onclick={onClose}>Cancel</hx-button>
				<hx-button type="submit" class="pa-btn pa-btn-primary" disabled={!canSubmit}
					>Add to channel</hx-button
				>
			</hx-div>
		</hx-form>
	{/if}
</hx-dialog>
