import type {
	LadderPorts,
	LadderStepCall,
	ReadyModule
} from '../../../src/commands/development-tooling/build-command/buildPartLadder.types';
import type {
	TaskBuildStage,
	WorkerOutcome
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { partLimit } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

export const badge: ReadyModule = {
	id: 'hub.component.shared-primitives-pill',
	name: 'Pill',
	source: 'packages/hub/src/components/shared-primitives/Pill.svelte',
	import: '@harness/kit/Pill.svelte',
	kit: true,
	purpose: 'Status badge chip',
	inputs: [{ name: 'label', type: 'string', required: true }],
	states: ['default'],
	preview: 'Open',
	facts: ['renders a pill']
};

export function setup(overrides: Partial<LadderPorts> = {}) {
	const receipt = receiptFixture(buildPlanFixture(), { parts: 'Pill' });
	const part = receipt.taskBuild!.parts[0];
	const calls: LadderStepCall[] = [];
	const tested: string[] = [];
	const audited: string[] = [];
	const ports: LadderPorts = {
		computer: 'dcnuc3',
		shortlist: [badge],
		rows: [{ id: 'e9', kind: 'text', value: 'Open', box: { x: 0, y: 0, width: 40, height: 18 } }],
		crop: 'output/build-plans/HubListsPage/run-test/shared-1.png',
		scriptWire: () => '<Pill label={label} />',
		auditWireOnly: ({ source }) => (audited.push(source), []),
		runStep: async (call) => {
			calls.push(call);
			return {
				status: 'review',
				checkpoint: 'chk',
				costUsd: call.way === 'script-wire' ? 0 : 0.02,
				checkPassed: true,
				source: '<Pill label={label} />',
				queuedMinutes: 0.25
			};
		},
		runTester: async (step) => (tested.push(step), { passed: true, detail: '1 rows seen' }),
		reserve: async () => true,
		release: () => undefined,
		record: async (row) => {
			part.stages.push(row);
			receipt.costUsd += row.costUsd;
		},
		...overrides
	};
	return { receipt, part, calls, tested, audited, ports };
}

export const judge = {
	rows: 'output/build-plans/HubListsPage/run-test/part-rows.json',
	hash: 'ab12'.repeat(16)
};
/** The tester's verdict on code a worker wrote, as build 1ye21rp7gq kept it for SegmentedControl. */
export const rowsFailed =
	'shared-3.png expected the part 193x26 px, the size the design crop draws it; seen 195x29 px (+2 more)';
export const checkFailed = {
	status: 'failed',
	error: 'Declared task check failed after 2 rounds.'
};
export const sonnet = { model: 'claude-sonnet-5-5', intelligence: 'high' };
/**
 * A worker whose CLI call was stopped at its 15 min wall limit while it still worked: no check ran,
 * so it reports no judged turn, and its cost is not counted (the page of build 9khwzhp8h7, #1402).
 */
export const cliStopped = {
	...{ status: 'failed', error: 'Task CLI timed out.' },
	...{ checkPassed: false, costUsd: 0 }
} as const;
/**
 * A worker the build stopped at the part limit while it still worked, in the limit's own words: no
 * check ran to its end, so it reports no judged turn (Work list toolbar in build k4fn2r6t9p, #1413).
 */
export const partStopped = { ...cliStopped, error: partLimit().reason, costUsd: 0.9 } as const;

export const stage = (
	stage: TaskBuildStage['stage'],
	more: Partial<TaskBuildStage>
): TaskBuildStage => ({
	...{ stage, actor: 'harness part tester', result: 'fail', detail: '', minutes: 1, costUsd: 0 },
	...more
});
/** One round a receipt holds: the worker's row on its step, then the tester's row when it judged. */
export const round = (
	step: 1 | 2,
	code: Partial<TaskBuildStage>,
	tester?: Partial<TaskBuildStage>
) => [
	stage('code', {
		...{ actor: 'claude-haiku-5-5', cause: 'code', turns: 2, costUsd: 0.5 },
		...{ step: `haiku-write-${step}`, detail: `worker failed: ${checkFailed.error}`, ...code }
	}),
	...(tester ? [stage('tester', { cause: 'code', ...tester })] : [])
];
export const verdict = (said: string) => ({ detail: `judge ${judge.hash}: ${said}` });
/** How a receipt keeps the steps of rows: named for Haiku before #1443, for the round alone since. */
export const keptAs = [
	['haiku-write-N', (rows: TaskBuildStage[]) => rows],
	['write-N', (rows: TaskBuildStage[]) => rows.map((row) => ({ ...row, step: sinceRename(row) }))]
] as const;
const sinceRename = ({ step }: TaskBuildStage) => step?.replace('haiku-', '') as typeof step;

/** A run the ladder asks again at no charge: it spent no turn of the part. */
const free = { cause: 'infra' as const, turns: 0, costUsd: 0 };
const cliStop = `worker failed: ${cliStopped.error}`;
/** How a worker's row in a receipt may have ended, in the words the build keeps. */
export const ended = {
	waited: {
		...free,
		detail: 'worker blocked: waiting for resources (CPU and memory reservations)'
	},
	/** Stopped at the call limit, as build 9khwzhp8h7 kept three rounds of its page. */
	stopped: { detail: cliStop, turns: 1, costUsd: 0 },
	/** The same words on a row that spent no turn: a retry the ladder gave free. */
	stoppedFree: { ...free, detail: cliStop },
	quiet: { ...free, detail: `${cliStop.slice(0, -1)}: it printed nothing for too long.` },
	quota: { ...free, detail: 'worker failed: Claude quota exhausted.' },
	refused: {
		...{ turns: 1, costUsd: 0 },
		detail:
			'worker failed: Claude task failed; inspect CLI authentication, permissions or model access.'
	},
	atLimit: { detail: 'worker failed: stopped at the 17 min part limit', turns: 1 },
	/** The limit's words on a row whose worker took no turn of the part: no round of the coder's. */
	atLimitIdle: { detail: 'worker failed: stopped at the 17 min part limit', turns: 0, costUsd: 0 }
};
/** These rows after a first round that was stopped at the call limit. */
export const afterStop = (second: TaskBuildStage[] = []) => [...round(1, ended.stopped), ...second];
/** Each limit that stops a worker at work: its name, the worker's outcome and the row it leaves. */
export const stops = [
	['call', cliStopped, ended.stopped.detail],
	['part', partStopped, ended.atLimit.detail]
] as const;
/**
 * The first two rounds of Work list toolbar as the receipt of build k4fn2r6t9p kept them (#1413):
 * both workers were stopped at the part limit; the files of round 1 were judged and failed on real
 * rows, round 2 left nothing judged. Haiku then wrote round 3 as well.
 */
export const toolbarFirst = round(
	1,
	{ ...ended.atLimit, minutes: 17.45208260105, costUsd: 0.62121989 },
	verdict(
		'main-0.png expected the part 678x44 px, the size the design crop draws it (each side within 2px or 4%); seen 678x48 px (+2 more); eye review REAL: The built segmented control starts about 15px further right and is narrower than the approved one'
	)
);
export const toolbarRounds = [
	...toolbarFirst,
	...round(2, { ...ended.atLimit, minutes: 17.784012398133335, costUsd: 0.9093964499999999 })
];
/**
 * Round 1 of Work item list as two receipts kept it (#1425): stopped at the call limit in build
 * k4fn2r6t9p and at the part limit in build khz1abxk0r, with nothing judged. Haiku wrote round 2.
 */
export const listStops = {
	call: round(1, { ...ended.stopped, minutes: 15.453257056150001, costUsd: 0.38120255 }),
	part: round(1, { ...ended.atLimit, minutes: 17.481310169116664, costUsd: 1.0197684 })
};
/** What the tester said when it was no fault of the code. */
export const faults = {
	unstyled:
		'shared-1.png expected the picture of the part as the design crop draws it; seen an unstyled picture: the stylesheet is missing',
	unread:
		"the design's look could not be read for 1 of this part's design elements (e7); a plan/contract defect the worker cannot fix: re-plan the page"
};

/**
 * A judged build of the Pill alone: `outcome` is its worker, run by run; the tester's verdict names
 * failing rows until a run passes, and a run that reports no judged turn leaves no verdict. Gives
 * who the build asked to write each round, who wrote it and the step its row is kept under. The
 * fake worker reports the model it was asked for, as a real one does.
 */
export async function pillRounds(
	outcome: (run: number) => Partial<WorkerOutcome>,
	receipt = pillReceipt()
) {
	const fake = fakePorts((_module, run) => outcome(run));
	const { source, work } = fake.ports;
	const coders: unknown[] = [];
	const fixed = { parts: [{ part: 'Pill', rows: [] }], page: [] };
	fake.ports.judge = async () => ({ ...judge, out: '/builds/part-tester/HubListsPage/run-test' });
	fake.ports.source = async (path) => (path === judge.rows ? JSON.stringify(fixed) : source(path));
	let [passed, judged] = [false, false];
	const said = () => (passed ? '2 rows seen' : rowsFailed);
	fake.ports.verdict = async () => (judged ? said() : undefined);
	fake.ports.work = async (...asked: Parameters<typeof work>) => {
		const { coder } = Object(asked[3]) as { coder?: typeof sonnet };
		coders.push(coder ?? 'default');
		const worked = await work(...asked);
		passed = worked.checkPassed;
		judged = passed || worked.turns !== undefined;
		return coder ? { ...worked, model: coder.model } : worked;
	};
	const result = await runTaskBuild(receipt, buildPlanFixture(), fake.ports, async () => undefined);
	const pill = result.taskBuild!.parts[0];
	const written = pill.stages.filter((row) => row.stage === 'code');
	const [wrote, steps] = [written.map((row) => row.actor), written.map((row) => row.step)];
	return { fake, coders, result, pill, wrote, steps };
}
export const pillReceipt = () => receiptFixture(buildPlanFixture(), { parts: 'Pill' });
