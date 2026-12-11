// @harness-uid u_kw7hf3onif
import { changeCheckArgv } from './buildChangeCheck';
import { reusedArgv } from './buildOwnRows';
import type { ContractRow, PartRows } from './buildPartRows.types';
import { requiredUses } from './buildPartUses';
import { shellInput } from './buildShellBrief';
import { slotInput } from './buildSlotBrief';
import { buildTaskBrief } from './buildTaskBrief';
import { partCheckMs } from './part-tester/partCheckTime';
import { eyePassLooks } from './part-tester/partEyePass';
import { partTesterEntry } from './part-tester/partTesterHash';
import { workerTestArgv } from './part-tester/workerTestArgv';
import type {
	BuildJudge,
	BuildPart,
	PlanPart,
	PublishedPlan,
	TaskBuild,
	TaskInputOptions
} from './buildTask.types';

const field = (part: PlanPart) => ({
	name: part.name
		.toLowerCase()
		.replace(/[^a-z0-9]+(.)?/g, (_, next: string | undefined) => (next ?? '').toUpperCase()),
	type: 'unknown',
	required: false,
	description: part.description,
	unknownReason: 'The published plan names this data but not its type.'
});

/** A workspace test runs through its package's test entrypoint, which prepares SvelteKit first. */
export const checkArgv = workerTestArgv;

/** The name a part's tester report and screenshots share: its crop's, so they sit together. */
export const partStem = (part: Pick<BuildPart, 'image' | 'component'>) =>
	(part.image ?? part.component).replace(/\.[^.]+$/, '');

/**
 * The part's own test, then the build's shared tester against the fixed rows and the parts it
 * must be made from: the one judge. An existing component has no test of this build's.
 */
export function partJudgeArgv(build: TaskBuild, part: BuildPart, judge: BuildJudge) {
	const used = build.parts.filter((child) => part.uses.includes(child.name));
	const layouts = used.filter((child) => child.kind === 'layout');
	const shells = layouts.map((child) => [child.name, child.target]);
	return [
		...['bun', 'run', partTesterEntry, '--part', part.name, '--kind', part.kind],
		...['--target', part.target, ...(part.existing ? [] : ['--test', part.test])],
		...['--rows', judge.rows, '--hash', judge.hash],
		...['--out', judge.out, '--stem', partStem(part)],
		...(judge.libs ? ['--libs', judge.libs] : []),
		// The eye reviewer of a tier-1 fail, and of a few passes: a build that kept none is judged by tier 1 alone.
		...(build.eyeModel ? ['--eye-model', build.eyeModel, '--eye-pass', String(eyePassLooks)] : []),
		...(part.scaffold ? ['--scaffold', part.scaffold] : []),
		// A component reused as it is from the shared list is judged on its own rows.
		...reusedArgv(build, part),
		// One argument for them all: the task queue takes at most 32, and a page composes many parts.
		...(used.length ? ['--uses', used.map((child) => child.target).join(',')] : []),
		// The shared layout parts among them: used as they are, and never drawn again.
		...(shells.length ? ['--layouts', JSON.stringify(shells)] : [])
	];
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

/** One fixed row as a contract input, so the task's contract hash covers it. */
const rowInput = (row: ContractRow) => ({
	name: `row ${row.id} ${row.kind}`,
	type: row.kind === 'text' ? 'visible text' : `${row.role} control`,
	required: true,
	description:
		(row.kind === 'text'
			? 'A person sees this text in the rendered part.'
			: 'A person reaches this control by its role and accessible name.') +
		(row.data ? ` Plan data: ${row.data.join(', ')}.` : ''),
	examples: [row.value]
});

/** What the build fixed for the part: its rows, and the places it leaves open for other parts. */
const fixedInputs = (rows?: PartRows) => [
	...(rows?.rows.map(rowInput) ?? []),
	...(rows?.slots?.map(slotInput) ?? []),
	...(rows?.shell ? [shellInput(rows.shell)] : [])
];

const taskTitle = (part: BuildPart) =>
	`${part.action === 'edit' ? 'Edit' : 'Build'} ${part.kind} ${part.component}`;
/**
 * The build's check of one part: an edit is checked with every existing test before the tester.
 * A built part's check has the time its review needs: the page's is longer than a small part's.
 */
export function taskCheck(build: TaskBuild, part: BuildPart, judge?: BuildJudge) {
	const judged = judge ? partJudgeArgv(build, part, judge) : undefined;
	if (part.action === 'edit')
		return { argv: changeCheckArgv(build, part, judged), timeoutMs: 600000 };
	return { argv: judged ?? checkArgv(part.test), timeoutMs: partCheckMs(part.kind) };
}
/** Pure: the crop of a part's design, committed in the plan folder, as its coder is given it. */
const designImages = (plan: PublishedPlan, part: BuildPart) =>
	part.image ? { designImages: [`${plan.folder}/${part.image}`] } : {};

/** Pure: the module task that asks the code worker to build one planned part from its contract. */
export function buildTaskInput(
	plan: PublishedPlan,
	build: TaskBuild,
	part: BuildPart,
	{ module, landed = {}, rows, judge }: TaskInputOptions
) {
	const page = part.kind === 'page';
	const judged = judge && rows ? { judge, rows } : undefined;
	// A child the plan names but the design does not draw here is neither briefed nor judged.
	const asked = { ...part, uses: requiredUses(part.uses, judged?.rows.unshown) };
	return {
		id: part.task,
		title: taskTitle(part),
		feature: build.feature,
		module,
		moduleGoal: `Render the ${part.name} of the approved ${plan.name} design.`,
		verificationFiles: [part.test],
		// The crop the brief names is also given to the coder as a picture with its prompt.
		...designImages(plan, part),
		instructions: buildTaskBrief(plan, build, asked, { landed, rows: judged?.rows }),
		check: taskCheck(build, asked, judged?.judge),
		wantedContract: {
			responsibility: `${part.name}: ${part.description}`,
			inputs: [...(page ? plan.data.map(field) : [propsInput]), ...fixedInputs(judged?.rows)],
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
