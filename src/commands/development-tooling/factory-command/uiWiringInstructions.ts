import type { z } from 'zod';
import type { DesignMatchFeedback } from './factoryRunUiDesignDiff.types';
import type { wiring } from './uiWiringPlan';
function reminderExamples(plan: z.infer<typeof wiring>) {
	if (plan.target !== 'Reminders') return '';
	const tile = plan.bindings.filter((b) => b.component.endsWith('/ReminderAgendaTile.svelte'));
	if (
		!tile.some((b) => b.kind === 'action' && b.prop === 'onOpen') ||
		!tile.some((b) => b.kind === 'field' && b.prop === 'openLabel')
	)
		return '';
	return [
		'ReminderAgendaTile.svelte is standalone. Its only button is Open. Use exactly <button type="button" data-action="onOpen" data-field="openLabel">{openLabel}</button>. You may add styling and an arrow. Keep the literal data-action on the button itself. openLabel supplies text only. No row variable, onclick, callback prop or other button in this file.',
		'Render both work and personal groups directly in HubRemindersPage.svelte. Use {#each [work, personal] as group} and {#each group.rows as row} inside it. The shell owns the scope switch. Do not add scope tabs, selection state or a setter.',
		'HubRemindersPage.svelte repeats the row markup. Always show <button type="button" data-action="onOpen" onclick={row.onOpen} disabled={!row.onOpen}>Open</button> in each article. Keep New reminder visible with data-action="onNewReminder". Never gate these controls on optional callback presence.'
	].join('\n');
}
function liveDeclarations(plan: z.infer<typeof wiring>) {
	const files = new Map<string, Set<string>>();
	for (const { component, prop } of plan.bindings) {
		const names = files.get(component) ?? new Set<string>();
		names.add(prop);
		files.set(component, names);
	}
	return Array.from(files, ([path, props]) => ({
		path,
		declaration: 'let { ' + Array.from(props).join(', ') + ' } = $props();'
	}));
}
function referenceCropNote(referenceCrops: unknown): string {
	if (!Array.isArray(referenceCrops) || !referenceCrops.length) return '';
	return [
		'Visual reference crops from the approved prototype are pinned below. Render the part with its exact data-part attribute so the built output matches these reference crops. Never render design-only prototype sections (marked data-design-only, such as "How this page is made", factory/module lists, labels toggle overlays, inspectors, or mock-data tools); they are hidden by default (only shown under ?design=1 or #design) and do not belong in the built app:',
		JSON.stringify(referenceCrops)
	].join('\n');
}

export function feedbackDiffImages(facts: Record<string, unknown>): string[] | undefined {
	const raw = (facts.designMatchFeedback as { diffImagesBase64?: unknown } | undefined)
		?.diffImagesBase64;
	const imgs = Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
	return imgs.length ? imgs : undefined;
}

function formatPartFeedback(fb: Partial<DesignMatchFeedback>): string[] {
	const cropLines = (fb.crops ?? []).map((c) => {
		const diffRef = c.diffPngPath ? ` [diff: ${c.diffPngPath}]` : '';
		return `- ${c.cropId} (${c.state}/${c.viewport}): ${c.matchPercent.toFixed(1)}% vs target ${c.targetPercent}%${diffRef} — ${c.summary}`;
	});
	return [
		`Part ${fb.part}: matched ${Number(fb.currentMatchPercent ?? 0).toFixed(1)}% (target ${fb.targetPercent ?? 90}%).`,
		...cropLines
	];
}

export function designMatchFeedbackPrompt(feedback: unknown): string {
	if (!feedback || typeof feedback !== 'object') return '';
	const fb = feedback as Partial<DesignMatchFeedback>;
	if (typeof fb.part !== 'string' || typeof fb.nextRound !== 'number') return '';
	const parts = Array.isArray(fb.parts) && fb.parts.length > 1 ? fb.parts : [fb];
	const header =
		parts.length > 1
			? `Design-match iteration round ${fb.nextRound} of ${fb.maxRounds ?? 5} for ${parts.map((p) => p.part).join(', ')}:`
			: `Design-match iteration round ${fb.nextRound} of ${fb.maxRounds ?? 5} for ${fb.part}:`;
	return [
		header,
		'Fix the biggest visual differences listed below (sizes, spacing, missing/extra elements, text) so every listed part matches its approved prototype crop (do not add design-only banners like "How this page is made" or prototype toolbars):',
		...parts.flatMap(formatPartFeedback),
		'Refine the previous Svelte code in facts.designMatchFeedback.previousCode rather than discarding working structure.'
	].join('\n');
}

export function buildInstructions(
	plan: z.infer<typeof wiring>,
	draft: boolean,
	referenceCrops?: unknown,
	designMatchFeedback?: unknown
) {
	const cropNote = referenceCropNote(referenceCrops);
	const feedbackNote = designMatchFeedbackPrompt(designMatchFeedback);
	if (draft)
		return [
			'Preserve the exact pinned visual prop contracts and assigned file schema. The runtime factories below await registration at assembly. Do not add callbacks or change props. No manual API glue. Put data-action="declaredProp" on each rendered button, link or interactive element using the matching action prop below. Annotate inputs with data-field="declaredProp". Do not render shell actions or unavailable content.',
			'Each file is standalone. Never import another component, even a sibling status card or tile. Repeat its markup inside the page. Only import type is allowed. Use exactly the pinned prop names, including defaults. Use data-action for delegation without inventing new handlers. Example for an onBack declaration: <button type="button" data-back data-action="onBack">Back</button>. For declared field title: <h1 data-field="title">{title}</h1>. Substitute this page’s exact keys.',
			'On HubProjectDetailPage and HubTaskDetailPage render the project mark as <span data-project-mark aria-hidden="true">{mark}</span>. The factory resolves that slot to the Projects icon. Do not derive or print icon names elsewhere.',
			'The component path identifies the owner. Every button including disabled and standalone controls needs a literal data-action matching an action prop exactly. A data-field or onclick alone does not declare an action.',
			JSON.stringify(
				plan.bindings.map(({ component, kind, label, prop }) => ({ component, kind, label, prop }))
			),
			reminderExamples(plan),
			cropNote,
			feedbackNote
		]
			.filter(Boolean)
			.join('\n');

	return [
		'Each file uses one instance script with the matching declaration below. A TypeScript annotation before the equals sign is allowed. No additional props, aliases, defaults, state, functions, module scripts or runtime imports. If a file has no bindings omit its script. Use only static markup for unbound content.',
		JSON.stringify(liveDeclarations(plan)),
		'Use each action and field exactly once in its own file. Pair an input field and action on one element with value={field} and oninput={action}. Never use bind:, function calls, event directives or raw HTML. Use native elements for interactive controls.',
		'Use only direct Svelte $props() bindings for these actions and fields. No inline callbacks, runtime imports or glue. Add data-action="propName" with onclick={propName} or the appropriate event. Add data-field="propName" to the element displaying {propName}. Return ui-part-code as JSON text {files:[{path,content}]}.',
		JSON.stringify(plan.bindings),
		JSON.stringify(plan.states),
		cropNote,
		feedbackNote
	]
		.filter(Boolean)
		.join('\n');
}
