<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_t5b23rmyog -->
<script lang="ts" module>
	import {
		type AddAgentToolInput,
		type PersonalToolKind,
		type ToolReadScope
	} from './personalAgents.types';
	import { PERSONAL_TOOL_KINDS, PERSONAL_TOOL_LABELS } from './personalAgents.labels';

	/** The tools an agent can still be given: every kind it does not already have. */
	export const availableToolKinds = (existing: readonly PersonalToolKind[]): PersonalToolKind[] =>
		PERSONAL_TOOL_KINDS.filter((kind) => !existing.includes(kind));

	/** The read scope is recommended as followed-only; "Always asks you first" is not part of the input. */
	export const DEFAULT_READ_SCOPE: ToolReadScope = 'followed';

	export function addToolInput(
		tool: PersonalToolKind,
		readScope: ToolReadScope
	): AddAgentToolInput {
		return { tool, readScope };
	}

	export const READ_SCOPE_OPTIONS: readonly { value: ToolReadScope; note: string }[] = [
		{ value: 'followed', note: 'Recommended. Follows the people this agent tracks.' },
		{ value: 'all', note: 'For an agent that sorts everything.' }
	];

	/** The label names who "followed" means, e.g. "Only chats with Dad". */
	export const scopeLabel = (scope: ToolReadScope, followedSummary: string): string =>
		scope === 'followed' ? `Only chats with ${followedSummary}` : 'All chats';

	export const SEND_RULE = 'Every message waits in a Send card. This cannot be turned off.';
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	let {
		open,
		agentName,
		followedSummary,
		existingTools,
		onSubmit,
		onClose
	}: {
		open: boolean;
		agentName: string;
		/** Who "followed" means, e.g. "Dad". */
		followedSummary: string;
		existingTools: readonly PersonalToolKind[];
		onSubmit: (input: AddAgentToolInput) => Promise<void>;
		onClose: () => void;
	} = $props();

	const available = $derived(availableToolKinds(existingTools));
	let tool = $state<PersonalToolKind | null>(
		untrack(() => availableToolKinds(existingTools)[0] ?? null)
	);
	let readScope = $state<ToolReadScope>(DEFAULT_READ_SCOPE);
	let busy = $state(false);
	let failed = $state(false);
	let dialog = $state<HTMLDialogElement>();

	function reset() {
		tool = availableToolKinds(existingTools)[0] ?? null;
		readScope = DEFAULT_READ_SCOPE;
		failed = false;
	}

	/** Opens the native dialog modally when `open` turns on; each opening starts from the defaults. */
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

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!tool) return;
		busy = true;
		failed = false;
		try {
			await onSubmit(addToolInput(tool, readScope));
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
	aria-labelledby="pa-add-tool-title"
	onclose={handleClose}
>
	{#if open}
		<hx-form class="pa-dialog-body" onsubmit={submit}>
			<hx-div class="pa-dialog-head">
				<hx-h2 class="pa-dialog-title" id="pa-add-tool-title">Give {agentName} a tool</hx-h2>
				<hx-button type="button" class="pa-icon-btn" aria-label="Close" onclick={onClose}
					>&times;</hx-button
				>
			</hx-div>

			<hx-div class="pa-field">
				<hx-span class="pa-label" id="pa-tool-label">Tool</hx-span>
				<hx-div class="pa-options" role="radiogroup" aria-labelledby="pa-tool-label">
					{#each available as kind (kind)}
						<hx-button
							type="button"
							role="radio"
							class="pa-option"
							aria-checked={tool === kind}
							onclick={() => (tool = kind)}>{PERSONAL_TOOL_LABELS[kind]}</hx-button
						>
					{/each}
				</hx-div>
			</hx-div>

			<hx-div class="pa-field">
				<hx-span class="pa-label" id="pa-scope-label">What may it read?</hx-span>
				<hx-div
					class="pa-options pa-options-wide"
					role="radiogroup"
					aria-labelledby="pa-scope-label"
				>
					{#each READ_SCOPE_OPTIONS as option (option.value)}
						<hx-button
							type="button"
							role="radio"
							class="pa-option pa-option-wide"
							aria-checked={readScope === option.value}
							onclick={() => (readScope = option.value)}
						>
							<hx-span class="pa-option-title">{scopeLabel(option.value, followedSummary)}</hx-span>
							<hx-span class="pa-option-note">{option.note}</hx-span>
						</hx-button>
					{/each}
				</hx-div>
			</hx-div>

			<hx-div class="pa-field">
				<hx-span class="pa-label">Sending</hx-span>
				<hx-div class="pa-locked" aria-label="Always asks you first">
					<hx-span class="pa-option-title">Always asks you first</hx-span>
					<hx-span class="pa-option-note">{SEND_RULE}</hx-span>
				</hx-div>
			</hx-div>

			{#if failed}
				<hx-p class="pa-error" role="alert">The tool could not be given. Try again.</hx-p>
			{/if}

			<hx-div class="pa-dialog-foot">
				<hx-button type="button" class="pa-btn" onclick={onClose}>Cancel</hx-button>
				<hx-button type="submit" class="pa-btn pa-btn-primary" disabled={!tool || busy}
					>Give tool</hx-button
				>
			</hx-div>
		</hx-form>
	{/if}
</hx-dialog>
