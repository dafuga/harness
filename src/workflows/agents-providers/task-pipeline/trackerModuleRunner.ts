// @harness-uid u_zrpuuxjlhj
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { buildModulePrompt, capText } from './escalationPolicy';
import type {
	ModuleExecutionInput,
	ModuleExecutionResult,
	TrackerShowPayload
} from './taskPipeline.types';
import { TrackerChildItemMissingError } from './TrackerChildItemMissingError';

const execFileAsync = promisify(execFile);

export async function runTrackerModuleSession(
	root: string,
	input: ModuleExecutionInput,
	signal: AbortSignal,
	pollMs = 15_000
): Promise<ModuleExecutionResult> {
	const started = Date.now();
	const title = `${input.feature} ${input.module.id}: ${input.module.title}`.slice(0, 68);
	const prompt = buildModulePrompt(input);
	try {
		const childId = await createAndLaunchChild(root, input, { title, prompt });
		return await waitForTrackerChild(root, childId, { started, pollMs, signal });
	} catch (error) {
		return {
			ok: false,
			summary: `Tracker launch failed for ${input.module.id}`,
			error: error instanceof Error ? capText(error.message, 1500) : 'Tracker launch failed',
			durationMs: Date.now() - started
		};
	}
}

async function detectProjectName(root: string): Promise<string> {
	try {
		const { stdout } = await execFileAsync('git', ['remote', 'get-url', 'origin'], {
			cwd: root,
			timeout: 5_000
		});
		const match = stdout.trim().match(/\/([^/]+?)(?:\.git)?$/);
		if (match?.[1]) return match[1];
	} catch {
		/* fallback to harness */
	}
	return 'harness';
}

async function createAndLaunchChild(
	root: string,
	input: ModuleExecutionInput,
	copy: { title: string; prompt: string }
): Promise<string> {
	const project = await detectProjectName(root);
	const addArgs = [
		'add',
		copy.title,
		'--parent',
		input.trackerItem,
		'--project',
		project,
		'--agent',
		project,
		'--computer',
		input.host,
		'--model',
		input.rung.model,
		'--notes',
		copy.prompt,
		'--json'
	];
	const { stdout } = await execFileAsync('tracker', addArgs, { cwd: root, timeout: 30_000 });
	const created = JSON.parse(stdout) as { id?: string; item?: { id?: string } };
	const childId = created.id ?? created.item?.id;
	if (!childId)
		throw new TrackerChildItemMissingError('tracker add did not return a child item id');
	await execFileAsync(
		'tracker',
		[
			'launch',
			childId,
			'--project',
			project,
			'--computer',
			input.host,
			'--model',
			input.rung.model
		],
		{ cwd: root, timeout: 30_000 }
	);
	return childId;
}

async function waitForTrackerChild(
	root: string,
	childId: string,
	opts: { started: number; pollMs: number; signal: AbortSignal }
): Promise<ModuleExecutionResult> {
	while (!opts.signal.aborted) {
		const { stdout } = await execFileAsync('tracker', ['show', childId, '--json'], {
			cwd: root,
			timeout: 20_000
		});
		const outcome = parseTrackerPoll(
			childId,
			JSON.parse(stdout) as TrackerShowPayload,
			opts.started
		);
		if (outcome) return outcome;
		await delay(opts.pollMs, opts.signal);
	}
	return { ok: false, summary: `Aborted waiting for ${childId}`, error: 'aborted' };
}

export function parseTrackerPoll(
	childId: string,
	item: TrackerShowPayload,
	started: number
): ModuleExecutionResult | null {
	const latest = item.runs?.at(-1);
	const metrics = readRunMetrics(latest, started);
	if (item.status === 'done') {
		const note = trackerCommitNote(item, latest?.started_at ?? started);
		const commit = extractCommit(note);
		return {
			ok: Boolean(commit),
			commit,
			summary: capText(note ?? `Tracker child ${childId} finished without a worker commit`, 300),
			...metrics
		};
	}
	if (latest?.state === 'finished' && latest.outcome !== 'done') {
		const reason = latest.outcome ?? 'failed';
		return {
			ok: false,
			summary: `Tracker child ${childId} finished with ${reason}`,
			error: `tracker child ${childId} outcome: ${reason}`,
			...metrics
		};
	}
	return null;
}

function trackerCommitNote(item: TrackerShowPayload, startedAt: number): string | undefined {
	if (extractCommit(item.done_note)) return item.done_note;
	const receipts = item.notes_log?.filter(
		({ at, text }) => Date.parse(at) >= startedAt && extractCommit(text)
	);
	return receipts?.at(-1)?.text;
}

function readRunMetrics(
	latest: NonNullable<TrackerShowPayload['runs']>[number] | undefined,
	started: number
) {
	if (!latest) return { inputTokens: 0, outputTokens: 0, durationMs: Date.now() - started };
	const start = latest.started_at ?? started;
	const end = latest.ended_at ?? Date.now();
	return {
		inputTokens: latest.input_tokens ?? 0,
		outputTokens: latest.output_tokens ?? 0,
		durationMs: latest.duration_ms ?? end - start
	};
}

function extractCommit(note?: string): string | undefined {
	const match = note?.match(/\bcommit[:\s]+`?([0-9a-f]{7,40})\b/i);
	return match?.[1];
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		const timer = setTimeout(resolve, ms);
		signal.addEventListener(
			'abort',
			() => {
				clearTimeout(timer);
				resolve();
			},
			{ once: true }
		);
	});
}
