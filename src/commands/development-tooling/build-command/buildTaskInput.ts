// @harness-uid u_kw7hf3onif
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

/** The shared app token source; the brief may name it because it is read-only design data. */
const tokenSource = 'packages/reports/src/lib/styles/app-tokens.css';

/** A workspace test runs through its package's test entrypoint, which prepares SvelteKit first. */
export function checkArgv(test: string) {
	const workspace = /^(packages\/[^/]+)\/(.+)$/.exec(test);
	return workspace
		? ['bun', 'run', '--cwd', workspace[1], 'test:unit', workspace[2]]
		: ['bun', 'x', 'vitest', 'run', test];
}

/** Pure: the module task that asks the code worker to build one planned part from its contract. */
export function buildTaskInput(
	plan: PublishedPlan,
	build: TaskBuild,
	part: BuildPart,
	module: string
) {
	const data = plan.data.filter((row) => part.kind === 'page' || row.usedBy.includes(part.name));
	const instructions = [
		`Build the ${part.kind} ${part.component} ("${part.name}") in ${part.target} for the approved ${plan.name} design.`,
		`What it shows: ${part.description}`,
		...(part.decision ? [`Plan decision: ${part.decision}`] : []),
		...(part.image ? [`Design crop: ${plan.folder}/${part.image}`] : []),
		...layoutTargets(plan, part),
		`Composes: ${composes(build, part)}`,
		`Data it shows:\n${list(data)}`,
		'Build from this contract and the design crop only: do not open, copy or adapt other implementation files. Import the parts it composes by relative path and read only their props.',
		`Write ${part.test}: render it with svelte/server and assert its visible text.`,
		'Take every value it shows as a typed prop, so the part that composes it can pass real data; use the design values only in the test.',
		`Use only --hx-* tokens defined in ${tokenSource} (you may read it); no literal colours.`,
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
			inputs: data.map(field),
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

function composes(build: TaskBuild, part: BuildPart) {
	const used = build.parts.filter((child) => part.uses.includes(child.name));
	return used.length
		? '\n' + used.map((child) => `- ${child.component}: ${child.target}`).join('\n')
		: 'none';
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
