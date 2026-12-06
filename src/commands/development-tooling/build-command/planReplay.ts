// @harness-uid u_kw7hf3onif
import { mkdir, mkdtemp, readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';

/** One recorded plan step, as every real plan run writes it beside its plan. */
const recorded = z.object({
	inputs: z.object({ prompt: z.string() }),
	measurement: z.object({ model: z.string().min(1), costUsd: z.number().nonnegative() }),
	output: z.unknown()
});

/** A new run folder of the page: a MOCK run stays in the cache, unpublished, never beside real runs. */
export async function newPlanRun(root: string, name: string, replies?: string) {
	const base = replies ? '.cache/harness/mock-plans' : 'output/build-plans';
	const folder = join(root, base, encodeURIComponent(name));
	await mkdir(folder, { recursive: true });
	return mkdtemp(join(folder, 'run-'));
}

const hasSteps = async (folder: string) =>
	(await readdir(folder).catch(() => [] as string[])).some((name) => /^step-.+\.json$/.test(name));

/** The newest committed run of the page that recorded its model replies. */
async function newestRecordedRun(root: string, name: string) {
	const base = join('output/build-plans', encodeURIComponent(name));
	const runs = (await readdir(join(root, base)).catch(() => [] as string[])).filter((entry) =>
		entry.startsWith('run-')
	);
	const git = new GitAdapter(root);
	const dated = await Promise.all(
		runs.map(async (entry) => {
			const folder = join(base, entry);
			const time = Number((await git.attempt(['log', '-1', '--format=%ct', '--', folder])) ?? 0);
			return { folder: join(root, folder), time };
		})
	);
	for (const run of dated.filter((r) => r.time > 0).sort((a, b) => b.time - a.time))
		if (await hasSteps(run.folder)) return run.folder;
	return undefined;
}

/**
 * The recorded plan run a MOCK plan replays: the folder asked for, else the newest committed run
 * of the page. Throws, before any picture is rendered, when there is nothing to replay.
 */
export async function planReplies(root: string, name: string, asked?: string) {
	const folder = asked ? resolve(root, asked) : await newestRecordedRun(root, name);
	if (folder && (await hasSteps(folder))) {
		console.error(`MOCK plan: replaying the model replies recorded in ${relative(root, folder)}.`);
		return folder;
	}
	throw new ExpectedCliError(
		`MOCK plan: no recorded model replies for ${name}` +
			(asked ? ` in ${asked}` : '') +
			`. Record them with one real run (harness plan page ${name}) or pass --replies <run folder>.`
	);
}

/** Whether a recorded replay folder contains attempt 1 of the given stage name. */
export async function hasRecordedStage(folder: string | undefined, stage: string) {
	if (!folder) return false;
	return (await readFile(join(folder, `step-${stage}-1.json`), 'utf8').catch(() => undefined)) !== undefined;
}

/**
 * The recorded reply of one plan step at its attempt, in place of a model call: the model it
 * names, the output it gave, and no cost. A missing step ends the mock run; a prompt that has
 * changed since the recording is reported and still replayed.
 */
export async function replayReply(
	folder: string,
	step: { stage: string; prompt: string },
	attempt: number
) {
	const file = join(folder, `step-${step.stage}-${attempt}.json`);
	const text = await readFile(file, 'utf8').catch(() => undefined);
	if (text === undefined)
		throw new ExpectedCliError(
			`MOCK plan: no recorded reply ${file}. The plan asks for a step the recording never made; record it again with a real run.`
		);
	const reply = recorded.parse(JSON.parse(text));
	const saved = reply.measurement.costUsd.toFixed(4);
	console.error(
		`MOCK replay step-${step.stage}-${attempt} (recorded ${reply.measurement.model}, USD ${saved} not spent); no model called.`
	);
	if (reply.inputs.prompt !== step.prompt)
		console.error(`MOCK replay step-${step.stage}-${attempt}: its prompt changed since recording.`);
	return { model: reply.measurement.model, costUsd: 0, data: reply.output, usage: undefined };
}
