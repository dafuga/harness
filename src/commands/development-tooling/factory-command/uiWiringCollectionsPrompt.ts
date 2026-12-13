// @harness-uid u_kw7hf3onif
import { collectionSpecFor } from './uiWiringCollectionSpecs';

/** Build prompt hook for list targets (empty for passthrough/needs targets). */
export function collectionsPromptText(target: string): string {
	const spec = collectionSpecFor(target);
	if (!spec) return '';
	const lines = [
		`List collection for ${spec.name} (one typed collection, never per-sample props):`,
		`- Bind the list to the ${spec.prop} collection from ${spec.factory}.${spec.step} (${spec.apiRequest}, port ${spec.port}). Render {#each ${spec.prop} as row (row.${spec.key})} and render EVERY row: never slice, cap or pad to the artboard sample count. 0 rows shows the empty-state line, 1 row shows one card with no placeholder siblings, and 9+ rows scroll inside the list container (overflow-y: auto with a max-height) instead of growing the page.`,
		spec.count
			? `- Show the heading count from the bound ${spec.count.prop} field (from ${spec.count.factory}.${spec.count.step}).`
			: '- Only show a count badge if the approved design includes one; never add a count pill or extra element that the design lacks.'
	];
	if (spec.factory === 'ReadProject')
		lines.push(
			'Bind apps from project.apps. Use only the latest TestFactory Home capture for each platform and build. Show Web, Mac and iPhone names, one status line and a working internal link. Missing captures show a designed No screenshot yet state. Never use a mock thumbnail or broken image.'
		);
	operationInstructions(spec, lines);
	if (spec.filters?.length)
		lines.push(
			`- Filters sit ABOVE the list, never inside a card: ${spec.filters.map((f) => f.label).join(', ')} chips or buttons narrow the collection, with counts beside them.`
		);
	lines.push(
		'- Search, when the design shows one, is a field inside a role="search" landmark above the list and only narrows the collection.',
		'- Cards contain heading, quiet metadata and the planned row link or action only: no form, input, select or textarea inside a card. Put explanations, text fields, selectors and confirmation steps in the item detail panel, sheet or dialog.'
	);
	if (spec.rowAction)
		lines.push(
			`- Stamp the single ${spec.rowAction.prop} action once inside the {#each} block (data-action="${spec.rowAction.prop}" onclick={${spec.rowAction.prop}}); the runtime supplies the current row. Never add numbered per-row handlers such as ${spec.rowAction.prop}2.`
		);
	lines.push(
		'- Same markup for every state: loading shows quiet placeholder rows, empty shows the empty-state line, error and offline show a message with retry, disabled and pending approval quiet the row action.'
	);
	return lines.join('\n');
}

function operationInstructions(spec: NonNullable<ReturnType<typeof collectionSpecFor>>, lines: string[]) {
	if (spec.factory === 'ReadTasks')
		lines.push('Only HubTasksPage.svelte owns the Open task link. Never place it inside HubHomeBoardCards. Open task is the plain internal route /tasks/:id from the current row.id. Use href={"/tasks/" + encodeURIComponent(row.id)}. Do not create an openTask callback.');
	if (spec.factory === 'ReadScheduled')
		lines.push('All, Tracker and Claude each re-run ReadScheduled with source all, tracker or claude respectively. Reset the cursor on change. Derive count from scheduled.length, never a sample count field.');
	if (spec.rowAction?.factory === 'OpenAgentChat')
		lines.push('Open chat opens a composer for the selected agent. Invoke OpenAgentChat only on Send with explicit text and the selected live run. Never post on open.');
}
