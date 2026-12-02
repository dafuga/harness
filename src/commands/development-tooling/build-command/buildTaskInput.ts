// @harness-uid u_kw7hf3onif
import type { PlanPart, PublishedPlan, TaskBuild } from './buildTask.types';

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

/** Pure: the module task that asks the code worker to build one planned page. */
export function buildTaskInput(plan: PublishedPlan, build: TaskBuild, module: string) {
	const instructions = [
		`Build the ${plan.name} page in ${build.target} from its approved design and published plan.`,
		`Plan: ${plan.folder}/plan.md and ${plan.folder}/run.json. Crops are the PNG files in ${plan.folder}.`,
		`Approved artboards (HTML, design revision ${plan.designRevision}): ${plan.artboards.join(', ')}.`,
		`Page sections:\n${list(plan.main)}`,
		`Shared parts (reuse an existing Hub component when one matches):\n${list(plan.shared)}`,
		`Data the page shows:\n${list(plan.data)}`,
		`Write ${build.test}: render the page with svelte/server and assert the visible text of each section.`,
		'Use the shared --hx-* tokens and existing Hub components; no literal colours.',
		`Write only ${build.target} and ${build.test}; the task refuses any other file.`,
		'Keep page-only markup and styles inside the page file; import existing components instead of adding new ones.'
	].join('\n\n');
	return {
		id: build.task,
		title: `Build ${plan.name}`,
		feature: build.feature,
		module,
		moduleGoal: `Render the approved ${plan.name} design.`,
		verificationFiles: [build.test],
		instructions,
		check: { argv: checkArgv(build.test), timeoutMs: 300000 },
		wantedContract: {
			responsibility: `Render the approved ${plan.name} design: ${plan.main.map((part) => part.name).join(', ')}.`,
			inputs: plan.data.map(field),
			outputs: [
				{ name: 'page', type: 'Svelte page', description: `The ${plan.name} route markup.` }
			],
			errors: []
		},
		model: build.codeModel,
		intelligence: build.intelligence,
		assignee: build.worker,
		estimatedDifficulty: 'medium'
	};
}
