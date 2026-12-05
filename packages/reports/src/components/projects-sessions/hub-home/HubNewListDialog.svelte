<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_wdnch5gndt -->
<script lang="ts" module>
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import type {
		HubList,
		HubListAgentOption,
		HubListArea,
		HubListCreateInput,
		HubListDue
	} from '$reports/lib/projects-sessions/hub-home/hubLists.types';

	/** Once the user edits the agents, changing the area stops re-selecting them. */
	export interface NewListDraft {
		name: string;
		area: HubListArea | null;
		showOnHome: boolean;
		due: HubListDue | null;
		agentIds: string[];
		agentsCustomized: boolean;
	}

	export const agentsForArea = (agents: readonly HubListAgentOption[], area: HubListArea | null) =>
		agents.filter((agent) => agent.area === area);

	/** Edit prefills the saved list; create preselects the scope's area and agents (Both asks). */
	export function initialDraft(
		initialList: HubList | null,
		scope: HubScope,
		agents: readonly HubListAgentOption[]
	): NewListDraft {
		if (initialList) {
			const { name, area, showOnHome, due, allowedAgentIds } = initialList;
			return {
				name,
				area,
				showOnHome,
				due,
				agentIds: [...allowedAgentIds],
				agentsCustomized: true
			};
		}
		const area = scope === 'both' ? null : scope;
		const agentIds = agentsForArea(agents, area).map((agent) => agent.id);
		return { name: '', area, showOnHome: true, due: null, agentIds, agentsCustomized: false };
	}

	export const canCreateList = (draft: NewListDraft): boolean =>
		draft.name.trim().length > 0 && draft.area !== null;

	export function chooseArea(
		draft: NewListDraft,
		agents: readonly HubListAgentOption[],
		area: HubListArea
	): NewListDraft {
		if (draft.agentsCustomized) return { ...draft, area };
		return { ...draft, area, agentIds: agentsForArea(agents, area).map((agent) => agent.id) };
	}

	export function removeAgent(draft: NewListDraft, agentId: string): NewListDraft {
		const agentIds = draft.agentIds.filter((id) => id !== agentId);
		return { ...draft, agentIds, agentsCustomized: true };
	}

	export function addAgent(draft: NewListDraft, agentId: string): NewListDraft {
		if (draft.agentIds.includes(agentId)) return draft;
		return { ...draft, agentIds: [...draft.agentIds, agentId], agentsCustomized: true };
	}

	/** Calls nothing and resolves to false while the name or the area is missing. */
	export async function submitNewList(
		draft: NewListDraft,
		onSubmit: (input: HubListCreateInput) => Promise<void> | void
	): Promise<boolean> {
		if (!canCreateList(draft) || draft.area === null) return false;
		const { showOnHome, due, area, agentIds } = draft;
		await onSubmit({ name: draft.name.trim(), area, showOnHome, due, allowedAgentIds: agentIds });
		return true;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import Modal from '$reports/components/Modal.svelte';
	import HubListDueDialog, { formatDueLabel } from './HubListDueDialog.svelte';

	let {
		open,
		mode = 'create',
		initialList = null,
		currentScope,
		agents,
		onSubmit,
		onClose
	}: {
		open: boolean;
		mode?: 'create' | 'edit';
		initialList?: HubList | null;
		currentScope: HubScope;
		agents: readonly HubListAgentOption[];
		onSubmit: (payload: HubListCreateInput) => Promise<void> | void;
		onClose: () => void;
	} = $props();

	let draft = $state<NewListDraft>(untrack(() => initialDraft(initialList, currentScope, agents)));
	let dueOpen = $state(false);
	let busy = $state(false);
	let chosen = $derived(draft.agentIds.flatMap((id) => agents.filter((a) => a.id === id)));
	let available = $derived(
		agentsForArea(agents, draft.area).filter((agent) => !draft.agentIds.includes(agent.id))
	);

	/** Each time the dialog opens it starts again from the saved list or the scope. */
	$effect(() => {
		if (open) untrack(() => (draft = initialDraft(initialList, currentScope, agents)));
	});

	function pickAgent(event: Event) {
		const value = (event.currentTarget as HTMLSelectElement).value;
		if (value) draft = addAgent(draft, value);
	}

	function saveDue(payload: { due: HubListDue | null }) {
		draft = { ...draft, due: payload.due };
		dueOpen = false;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		await submitNewList(draft, onSubmit).finally(() => (busy = false));
	}
</script>

<Modal isOpen={open} title={mode === 'edit' ? 'Edit list' : 'New list'} variant="section" {onClose}>
	<hx-form class="pl-dialog-body" onsubmit={save}>
		<hx-label class="pl-field">
			<hx-span class="pl-label">Name</hx-span>
			<hx-input type="text" autocomplete="off" bind:value={draft.name} />
		</hx-label>
		<hx-div class="pl-field">
			<hx-span class="pl-label" id="pl-area-label">Area</hx-span>
			<hx-div class="pl-segment" role="radiogroup" aria-labelledby="pl-area-label">
				{#each ['work', 'personal'] as const as area (area)}
					<hx-button
						type="button"
						role="radio"
						class="pl-option"
						aria-checked={draft.area === area}
						onclick={() => (draft = chooseArea(draft, agents, area))}
						>{area === 'work' ? 'Work' : 'Personal'}</hx-button
					>
				{/each}
			</hx-div>
		</hx-div>
		<hx-div class="pl-row">
			<hx-span class="pl-label" id="pl-home-label">Show on Home</hx-span>
			<hx-button
				type="button"
				role="switch"
				class="pl-switch"
				aria-labelledby="pl-home-label"
				aria-checked={draft.showOnHome}
				onclick={() => (draft.showOnHome = !draft.showOnHome)}
			></hx-button>
		</hx-div>
		<hx-div class="pl-row">
			<hx-span class="pl-label">{draft.due ? formatDueLabel(draft.due) : 'No date set'}</hx-span>
			<hx-button type="button" class="pl-btn" onclick={() => (dueOpen = true)}
				>{draft.due ? 'Change the date' : 'Add a date'}</hx-button
			>
		</hx-div>
		<hx-div class="pl-field">
			<hx-span class="pl-label">Agents</hx-span>
			<hx-div class="pl-chips">
				{#each chosen as agent (agent.id)}
					<hx-span class="pl-chip"
						>{agent.name}<hx-button
							type="button"
							class="pl-chip-remove"
							aria-label={`Remove ${agent.name}`}
							onclick={() => (draft = removeAgent(draft, agent.id))}>&times;</hx-button
						></hx-span
					>
				{/each}
			</hx-div>
			<hx-select class="pl-select" aria-label="Add an agent" onchange={pickAgent}>
				<hx-option value="">Add an agent</hx-option>
				{#each available as agent (agent.id)}<hx-option value={agent.id}>{agent.name}</hx-option
					>{/each}
			</hx-select>
		</hx-div>
		<hx-div class="pl-dialog-foot">
			<hx-button type="button" class="pl-btn" onclick={onClose}>Cancel</hx-button>
			<hx-button
				type="submit"
				class="pl-btn pl-btn-primary"
				disabled={!canCreateList(draft) || busy}
				>{mode === 'edit' ? 'Save list' : 'Create list'}</hx-button
			>
		</hx-div>
	</hx-form>
</Modal>

<HubListDueDialog
	open={dueOpen}
	listName={draft.name.trim() || 'New list'}
	initialDue={draft.due}
	showHomeToggle={false}
	onSave={saveDue}
	onClose={() => (dueOpen = false)}
/>
