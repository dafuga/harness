// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import type {
	FactoryAiReplayTranscript,
	FactoryFailureSort,
	FactoryJudgeRowVerdict,
	FactoryTaskPromptOptions
} from './factoryBuild.types';
import { actionShapeLines } from './factoryActionShapes';
import { sharedDocShapeLines } from './factoryBuildDocShapes';
import { upstreamOutputLines } from './factoryBuildSeam';
import { sharedInputLines } from './factorySharedInputs';
import type { FactoryJudgeLane, FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';

/** Fix the judge rows by SHA-256 hash before any worker starts. */
export function computeJudgeHash(parts: FactoryPlannedPart[]): string {
	const canonical = parts.map((part) => ({ unitId: part.unitId, judgeRows: part.judgeRows }));
	return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

/** Group parts into bottom-up topological dependency waves. */
export function computeDependencyWaves(parts: FactoryPlannedPart[]): FactoryPlannedPart[][] {
	const remaining = new Map(parts.map((part) => [part.stepId, part]));
	const built = new Set<string>();
	const waves: FactoryPlannedPart[][] = [];
	while (remaining.size > 0) {
		const wave: FactoryPlannedPart[] = [];
		for (const part of remaining.values()) {
			const depsMet = part.dependsOn.every((dep) => built.has(dep) || !remaining.has(dep));
			if (depsMet) wave.push(part);
		}
		if (wave.length === 0) {
			waves.push([...remaining.values()]);
			break;
		}
		wave.sort((a, b) => a.stepId.localeCompare(b.stepId));
		for (const part of wave) {
			remaining.delete(part.stepId);
			built.add(part.stepId);
		}
		waves.push(wave);
	}
	return waves;
}

/** The function a part's module must export: `execute<Name>`. */
export function factoryStepExportName(part: FactoryPlannedPart): string {
	return `execute${part.name}`;
}

/** Tools an AI part must call, taken from its ai-replay rows; empty for code parts. */
export function aiPartTools(part: FactoryPlannedPart): string[] {
	const rows = part.judgeRows.filter((row) => row.lane === 'ai-replay');
	return [...new Set(rows.flatMap((row) => row.expectedTools ?? []))];
}

/** A part with any ai-replay row is an AI part, even when its rows name no tools. */
export function isAiPart(part: FactoryPlannedPart): boolean {
	return part.judgeRows.some((row) => row.lane === 'ai-replay');
}

/** Outside-action families a part may reach through deps: prefer factory.json step.outsideActions when supplied. */
export function outsideActionFamilies(
	part: FactoryPlannedPart,
	declaredOutsideActions?: string[]
): string[] {
	const raw =
		declaredOutsideActions ??
		part.designRowsCovered
			.filter((row) => row.startsWith('permission:'))
			.map((row) => row.slice('permission:'.length));
	const families = raw
		.map((action) => action.split(':')[0])
		.filter((family) => family && family !== 'model-call' && family !== 'model');
	return [...new Set(families)].sort();
}

function outsideLines(part: FactoryPlannedPart, declaredOutsideActions?: string[]): string[] {
	const families = outsideActionFamilies(part, declaredOutsideActions);
	if (families.length === 0) return [];
	const actions =
		declaredOutsideActions !== undefined
			? declaredOutsideActions.filter((a) => !a.startsWith('model-call'))
			: part.designRowsCovered
					.filter((row) => row.startsWith('permission:') && !/^permission:model(-call)?:/.test(row))
					.map((row) => row.slice('permission:'.length));
	return [
		...(families.includes('d1')
			? [
					'Use the owner-bound TasksData adapter only. Never send SQL, table names, actor or owner. ReadTasks: deps.d1("read",{operation:"ReadTasks",cursor,limit,status}) returns {tasks,nextCursor}, optional cursor/status/limit (integer 1-100). ReadTaskDetail: deps.d1("read",{operation:"ReadTaskDetail",taskId}) returns {task,latestNote}. ControlTask: deps.d1("write",{operation:"ControlTask",taskId,action,requestId}) returns {receipt}. OpenTaskChat: deps.d1("write",{operation:"OpenTaskChat",taskId,message,requestId}) returns {receipt}. Call only the operation for this step. Do not fabricate outputs or implement navigation.'
				]
			: []),
		`Outside actions (${actions.join(', ')}) go only through deps: deps[<family>](action, request) — ALWAYS pass TWO arguments (first a string action name, second the request object), e.g. deps.git('commit', { paths, message }) or deps['git.commit']('commit', { paths, message }). Never pass the request object as the first argument. Families: ${families.join(', ')}. Each returns a result object or throws an Error with a code.`,
		'For a failure row about an outside action, add sample key $actions: { "<family>:<action>": { reply: <result> } or { error: "<ERROR_CODE>" } }. $actions never reaches input.',
		'Every success row whose code calls an outside action must script its realistic reply in $actions, shaped as your code reads it, e.g. { "git:commit": { reply: { commit: "3f2a9c1e7b" } } }. An unscripted call fails the row.',
		'Live adapters (send exactly these request fields; script replies with only these keys; a mismatch fails the row):',
		...actionShapeLines(actions)
	];
}

function depsType(
	part: FactoryPlannedPart,
	ai: boolean,
	declaredOutsideActions?: string[]
): string {
	const fn =
		'(action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>';
	const fields = outsideActionFamilies(part, declaredOutsideActions).map(
		(family) =>
			`${/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(family) ? family : JSON.stringify(family)}: ${fn}`
	);
	if (ai)
		fields.push(
			'tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>',
			'model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>>'
		);
	return fields.length > 0 ? `, deps: { ${fields.join('; ')} }` : '';
}

const SHARED_MODEL_LINE =
	'deps.model is the shared structuredDesignCall (host model queue, budget cap, mock mode): the only way to reach a model.';
const MODEL_SCRIPT_LINE =
	'Every failure row about the model (bad reply shape, non-object reply, budget cap, mock refusing a paid call) MUST add sample key $model: { reply: <what deps.model returns> } or { error: "<ERROR_CODE>" } (deps.model throws an Error with that code). Without $model the scripted model replies with placeholder text in every output field, so the row cannot be refused. Every ai-replay success row MUST also carry $model: { reply: <a realistic reply with every output field> }: the build keeps it as the mock reply of the step for factory runs. $model never reaches input.';
const NO_PROVIDER_LINE =
	'Never call a model provider yourself: no fetch to provider APIs, no SDK, no API key environment variables.';
const NO_HOST_LINE =
	'Never reach the host: no node:child_process, node:fs or other builtins, no require or import(), no process, globalThis, Bun or eval. The judge refuses such code.';
const MOCK_MODE_LINE =
	'In --mock runs, mock: true is normal — execute the step using deps (deps.model and outside-action adapters enforce mock guards). Never throw PAID_CALL_REFUSED_IN_MOCK merely because input.mock is true.';

function toolLine(tools: string[]): string {
	return tools.length > 0
		? `Call each tool once with an input object: ${tools.join(', ')}. Then call deps.model once with the tool results and return the outputs from its reply. Rethrow a model failure.`
		: 'Call deps.model once with the inputs as facts and return the outputs from its reply. Rethrow a model failure.';
}

function signatureLines(part: FactoryPlannedPart, declaredOutsideActions?: string[]): string[] {
	const fn = factoryStepExportName(part);
	const tools = aiPartTools(part);
	const ai = isAiPart(part);
	const exportLine = `Export: export async function ${fn}(input: Record<string, unknown>${depsType(part, ai, declaredOutsideActions)}): Promise<Record<string, unknown>>`;
	if (!ai) {
		return [
			exportLine,
			'Return exactly the outputs. When a required input is missing, throw an Error whose `code` is one of the errors.',
			...outsideLines(part, declaredOutsideActions)
		];
	}
	return [
		exportLine,
		'When refusing an input, action, or bad model reply, throw an Error whose `code` is one of the declared Errors.',
		...outsideLines(part, declaredOutsideActions),
		toolLine(tools),
		SHARED_MODEL_LINE,
		MODEL_SCRIPT_LINE
	];
}

/** Build a kind-specific coding task prompt with no existing code and no UI boilerplate. */
export function buildFactoryTaskPrompt(
	part: FactoryPlannedPart,
	options?: FactoryTaskPromptOptions
): string {
	return [
		`Implement ${part.unitKind} unit "${part.unitId}" (${part.name}) as one TypeScript module.`,
		'Use strict TypeScript. Narrow unknown fields before use. For throwing guards use function fail(code: string, message: string): never, or throw directly. Initialize every output on all paths.',
		`Goal: ${part.contract.responsibility}`,
		`Inputs: ${part.contract.inputs.join(', ') || 'none'}`,
		...upstreamOutputLines(part.contract.inputs, options?.upstreamOutputs),
		...sharedDocShapeLines([...part.contract.inputs, ...part.contract.outputs]),
		...sharedInputLines(part.contract.inputs),
		`Outputs: ${part.contract.outputs.join(', ') || 'none'}`,
		...(part.contract.outputs.length > 0
			? [
					`Return an object whose keys are EXACTLY ${JSON.stringify(part.contract.outputs)} (verbatim, including spaces/punctuation; no missing or extra keys).`
				]
			: []),
		`Errors: ${part.contract.errors.join(', ') || 'none'}`,
		...(part.name === 'SubmitAnswer' && part.stepId === 'submit-answer'
			? [
					'Exact tracker answer contract. Inputs {ask:{itemId,agentId,question,options:[{label,effect,recommended}],confirm?},choice:{option:number,confirmed?:true}|{text:string},answerId:string}. Return ONLY {answerRequest:{method:"POST",path:"/api/hub-home/chat",body:{kind:"answer",id:answerId,itemId:ask.itemId,agentId:ask.agentId,question:ask.question,text,...optionalFields}}}. No headers or url. For any 1-based choice.option in range use text=ask.options[option-1].label.trim() and include option. For ask.confirm deploy/money/secret require choice.confirmed true on options and include confirmed:true. Other: trim choice.text (1-2000 chars), omit option and confirmed. Reject stale ask.stale===true. Use these exact success sample shapes.'
				]
			: []),
		...signatureLines(part, options?.outsideActions),
		`Test rows it must pass:\n${JSON.stringify(part.judgeRows)}`,
		'Also write samples: for each test row id, the input object that row runs with. Every row with lane "failure" MUST throw one of the declared Errors (so give it inputs or a fatal $actions error that causes the code to throw a declared error code); all other rows get realistic valid values.',
		NO_PROVIDER_LINE,
		NO_HOST_LINE,
		MOCK_MODE_LINE,
		'Write fresh module code from the contract alone and import nothing; shared modules arrive through deps. Reply with { code, samples }.'
	].join('\n');
}

function verdict(row: FactoryJudgeRow, passed: boolean, reason: string): FactoryJudgeRowVerdict {
	return { rowId: row.id, lane: row.lane, passed, reason };
}

function toolProblem(row: FactoryJudgeRow, transcript: FactoryAiReplayTranscript) {
	const expected = row.expectedTools ?? [];
	for (const tool of expected) {
		if (!transcript.toolsCalled.includes(tool)) return `Missing expected tool call: ${tool}`;
		const input = transcript.toolInputs[tool];
		if (!input || typeof input !== 'object')
			return `Missing structured input object for tool: ${tool}`;
	}
	const unexpected = transcript.toolsCalled.find((tool) => !expected.includes(tool));
	if (expected.length > 0 && unexpected) return `Unexpected tool call: ${unexpected}`;
	return undefined;
}

/** Judge an AI-powered step per #1255: check tools called, inputs, and output shape — never wording. */
export function judgeAiStepReplay(
	row: FactoryJudgeRow,
	transcript: FactoryAiReplayTranscript
): FactoryJudgeRowVerdict {
	const problem = toolProblem(row, transcript);
	if (problem) return verdict(row, false, problem);
	const missing = (row.expectedOutputFields ?? []).find((field) => !(field in transcript.output));
	if (missing) return verdict(row, false, `Missing expected output field: ${missing}`);
	const tools = transcript.toolsCalled.join(', ');
	return verdict(
		row,
		true,
		`Verified tools [${tools}] and output shape for ${transcript.scenario}.`
	);
}

/** Sort a twice-failed non-contradictory step into #899 Spent 2–8 buckets (skipping picture steps). */
export function sortFactoryBuildFailure(lane: FactoryJudgeLane): FactoryFailureSort {
	const mapping: Record<
		FactoryJudgeLane,
		{ spentStep: FactoryFailureSort['spentStep']; bucket: string }
	> = {
		call: { spentStep: 'Spent 3', bucket: 'contract-call-mismatch' },
		cli: { spentStep: 'Spent 4', bucket: 'cli-surface-mismatch' },
		transition: { spentStep: 'Spent 5', bucket: 'state-transition-mismatch' },
		'flow-replay': { spentStep: 'Spent 6', bucket: 'flow-replay-mismatch' },
		failure: { spentStep: 'Spent 7', bucket: 'failure-policy-mismatch' },
		'ai-replay': { spentStep: 'Spent 8', bucket: 'ai-tool-or-shape-mismatch' }
	};
	return {
		...mapping[lane],
		skippedPictureSteps: true,
		handFixed: false
	};
}
