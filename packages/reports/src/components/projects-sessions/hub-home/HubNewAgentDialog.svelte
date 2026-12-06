<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_27dircaouq -->
<script lang="ts" module>
	import {
		type CreatePersonalAgentInput,
		type HubArea,
		type NewAgentDraft,
		type PersonalToolKind
	} from './personalAgents.types';
	import { PERSONAL_TOOL_KINDS, PERSONAL_TOOL_LABELS } from './personalAgents.labels';

	export const emptyDraft = (area: HubArea): NewAgentDraft => ({
		name: '',
		area,
		instructions: '',
		follows: [],
		tools: []
	});

	export const canCreateAgent = (draft: NewAgentDraft): boolean => draft.name.trim().length > 0;

	/** Adds a followed person; blank and repeated names (ignoring case) are skipped. */
	export function addFollow(follows: string[], raw: string): string[] {
		const name = raw.trim();
		const taken = follows.some((known) => known.toLowerCase() === name.toLowerCase());
		return !name || taken ? follows : [...follows, name];
	}

	export function toggleTool(tools: readonly PersonalToolKind[], kind: PersonalToolKind) {
		const next = new Set(tools.includes(kind) ? tools.filter((t) => t !== kind) : [...tools, kind]);
		return PERSONAL_TOOL_KINDS.filter((t) => next.has(t));
	}

	/** Calls nothing and resolves to false when the name is empty. */
	export async function submitNewAgent(
		draft: NewAgentDraft,
		onSubmit: (input: CreatePersonalAgentInput) => Promise<void>
	): Promise<boolean> {
		if (!canCreateAgent(draft)) return false;
		const { area, follows, tools } = draft;
		await onSubmit({
			name: draft.name.trim(),
			area,
			instructions: draft.instructions.trim(),
			follows,
			tools
		});
		return true;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';

	let {
		open,
		defaultArea = 'personal',
		onSubmit,
		onClose
	}: {
		open: boolean;
		defaultArea?: HubArea;
		onSubmit: (input: CreatePersonalAgentInput) => Promise<void>;
		onClose: () => void;
	} = $props();

	let draft = $state<NewAgentDraft>(untrack(() => emptyDraft(defaultArea)));
	let personName = $state('');
	let busy = $state(false);
	let failed = $state(false);
	let dialog = $state<HTMLDialogElement>();

	function reset() {
		draft = emptyDraft(defaultArea);
		personName = '';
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

	function addPerson() {
		draft.follows = addFollow(draft.follows, personName);
		personName = '';
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		failed = false;
		try {
			await submitNewAgent(draft, onSubmit);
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
	aria-labelledby="pa-new-agent-title"
	onclose={handleClose}
>
	{#if open}
		<hx-form class="pa-dialog-body" onsubmit={submit}>
			<hx-div class="pa-dialog-head">
				<hx-h2 class="pa-dialog-title" id="pa-new-agent-title">New agent</hx-h2>
				<hx-button type="button" class="pa-icon-btn" aria-label="Close" onclick={onClose}
					>&times;</hx-button
				>
			</hx-div>
			<hx-label class="pa-field">
				<hx-span class="pa-label">Name</hx-span>
				<hx-input type="text" autocomplete="off" bind:value={draft.name} />
			</hx-label>
			<hx-div class="pa-field">
				<hx-span class="pa-label" id="pa-area-label">Area</hx-span>
				<hx-div class="pa-segment" role="radiogroup" aria-labelledby="pa-area-label">
					{#each ['work', 'personal'] as const as area (area)}
						<hx-button
							type="button"
							role="radio"
							aria-checked={draft.area === area}
							class="pa-segment-item"
							onclick={() => (draft.area = area)}>{area === 'work' ? 'Work' : 'Personal'}</hx-button
						>
					{/each}
				</hx-div>
			</hx-div>
			<hx-label class="pa-field">
				<hx-span class="pa-label">What should it do?</hx-span>
				<hx-textarea rows="4" bind:value={draft.instructions}></hx-textarea>
			</hx-label>
			<hx-div class="pa-field">
				<hx-span class="pa-label">People to follow</hx-span>
				<hx-div class="pa-chips">
					{#each draft.follows as person (person)}
						<hx-span class="pa-person-chip"
							>{person}<hx-button
								type="button"
								class="pa-chip-remove"
								aria-label={`Stop following ${person}`}
								onclick={() => (draft.follows = draft.follows.filter((p) => p !== person))}
								>&times;</hx-button
							></hx-span
						>
					{/each}
				</hx-div>
				<hx-div class="pa-add-row">
					<hx-input
						type="text"
						aria-label="Add a person"
						placeholder="Add a person"
						bind:value={personName}
						onkeydown={(event: KeyboardEvent) => {
							if (event.key !== 'Enter') return;
							event.preventDefault();
							addPerson();
						}}
					/>
					<hx-button type="button" class="pa-btn" disabled={!personName.trim()} onclick={addPerson}
						>Add</hx-button
					>
				</hx-div>
			</hx-div>
			<hx-div class="pa-field">
				<hx-span class="pa-label">Tools it can use</hx-span>
				<hx-ul class="pa-tools">
					{#each PERSONAL_TOOL_KINDS as kind (kind)}
						<hx-li class="pa-tool">
							<hx-span class="pa-tool-title">{PERSONAL_TOOL_LABELS[kind]}</hx-span>
							<hx-button
								type="button"
								role="switch"
								class="pa-switch"
								aria-label={PERSONAL_TOOL_LABELS[kind]}
								aria-checked={draft.tools.includes(kind)}
								onclick={() => (draft.tools = toggleTool(draft.tools, kind))}
							></hx-button>
						</hx-li>
					{/each}
				</hx-ul>
			</hx-div>
			<hx-p class="pa-note"
				>It can read. Anything it wants to send comes to you as a Send card first.</hx-p
			>
			{#if failed}
				<hx-p class="pa-error" role="alert">The agent could not be created. Try again.</hx-p>
			{/if}
			<hx-div class="pa-dialog-foot">
				<hx-button type="button" class="pa-btn" onclick={onClose}>Cancel</hx-button>
				<hx-button
					type="submit"
					class="pa-btn pa-btn-primary"
					disabled={!canCreateAgent(draft) || busy}>Create agent</hx-button
				>
			</hx-div>
		</hx-form>
	{/if}
</hx-dialog>
