// @harness-uid u_kw7hf3onif
import { declaredProps } from './partProps';
import type { BuildPart, PlanPart, PublishedPlan, TaskBuild } from './buildTask.types';

const field = (part: PlanPart) => ({
	name: part.name
		.toLowerCase()
		.replace(/[^a-z0-9]+(.)?/g, (_, next: string | undefined) => (next ?? '').toUpperCase()),
	type: 'unknown',
	required: false,
	description: part.description,
	unknownReason: 'The published plan names this data but not its type.'
});

const list = (parts: PlanPart[]) =>
	parts.map((part) => `- ${part.name}: ${part.description}`).join('\n') || '- none';

/** A workspace test runs through its package's test entrypoint, which prepares SvelteKit first. */
export function checkArgv(test: string) {
	const workspace = /^(packages\/[^/]+)\/(.+)$/.exec(test);
	return workspace
		? ['bun', 'run', '--cwd', workspace[1], 'test:unit', workspace[2]]
		: ['bun', 'x', 'vitest', 'run', test];
}

/** A part is used by other parts: the plan lists data by element, so its content is props. */
const propsInput = {
	name: 'props',
	type: 'unknown',
	required: true,
	description:
		'Every text, count and state the design crop shows, passed in by the part that composes it.',
	unknownReason: 'The published plan lists page data by element, not by part.'
};

const propsRule =
	'Props: the plan lists page data by element, not by part, so nothing the crop shows is fixed content. Every text, label, count, date, name and on/off state in it is example data: take each as a typed prop through $props(), without a default, so the part that composes this one passes the real value. Take repeated rows as one array prop.';

/**
 * Pure: the module task that asks the code worker to build one planned part from its contract.
 * `landed` holds the source of each composed part's file on the build branch, by path.
 */
export function buildTaskInput(
	plan: PublishedPlan,
	build: TaskBuild,
	part: BuildPart,
	{ module, landed = {} }: { module: string; landed?: Record<string, string | undefined> }
) {
	const page = part.kind === 'page';
	const instructions = [
		`Build the ${part.kind} ${part.component} ("${part.name}") in ${part.target} for the approved ${plan.name} design.`,
		`What it shows: ${part.description}`,
		...(part.decision ? [`Plan decision: ${part.decision}`] : []),
		...(part.image ? [`Design crop: ${plan.folder}/${part.image}`] : []),
		...layoutTargets(plan, part),
		`Composes: ${composes(build, part, landed)}`,
		page ? `Data it shows:\n${list(plan.data)}` : propsRule,
		'Build from this contract and the design crop only: do not open, copy or adapt other implementation files. Import the parts it composes by relative path and pass each the props listed for it above.',
		page
			? `Write ${part.test}: render it with svelte/server and assert its visible text.`
			: `Write ${part.test}: render it with svelte/server with two different sets of props and assert the visible text of each.`,
		'Use the shared --hx-* tokens; no literal colours.',
		`Write only ${part.target} and ${part.test}; the task refuses any other file.`
	].join('\n\n');
	return {
		id: part.task,
		title: `Build ${part.kind} ${part.component}`,
		feature: build.feature,
		module,
		moduleGoal: `Render the ${part.name} of the approved ${plan.name} design.`,
		verificationFiles: [part.test],
		instructions,
		check: { argv: checkArgv(part.test), timeoutMs: 300000 },
		wantedContract: {
			responsibility: `${part.name}: ${part.description}`,
			inputs: page ? plan.data.map(field) : [propsInput],
			outputs: [
				{ name: 'markup', type: 'Svelte component', description: `The ${part.name} markup.` }
			],
			errors: []
		},
		model: build.codeModel,
		intelligence: build.intelligence,
		assignee: build.worker,
		estimatedDifficulty: part.kind === 'component' ? 'small' : 'medium'
	};
}

function composes(build: TaskBuild, part: BuildPart, landed: Record<string, string | undefined>) {
	const used = build.parts.filter((child) => part.uses.includes(child.name));
	const line = (child: BuildPart) =>
		`- ${child.component}: ${child.target}\n  Props: ${declaredProps(landed[child.target])}`;
	return used.length ? '\n' + used.map(line).join('\n') : 'none';
}

/** Sections and the page match the desktop artboard and, separately, the phone one. */
function layoutTargets(plan: PublishedPlan, part: BuildPart) {
	if (part.kind === 'component') return [];
	const [desktop, ...rest] = plan.artboards;
	const phone = rest.at(-1);
	return [
		`Desktop target: ${desktop} (${plan.folder}/artboard-0.png).`,
		...(phone
			? [
					`Phone target: ${phone} is its own layout (${plan.folder}/artboard-${plan.artboards.length - 1}.png); at widths up to 600px follow it instead of stacking the desktop layout.`
				]
			: [])
	];
}
