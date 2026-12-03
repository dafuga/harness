// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import type { DrawSession } from './designReferenceDrawing.types';
import type { ApprovalLineage, PendingChange, Recording } from './designChangeRecord.types';

const oid = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
const pendingChange = z.object({
	version: z.literal(1),
	page: z.string().min(1),
	change: z.string().min(1),
	base: z.object({ revision: oid, approvalItem: z.string().min(1) }),
	diffs: z.array(z.string().regex(/^diff-[\w-]+\.png$/)),
	drawn: z
		.record(z.string().regex(/^[\w-]+\.html$/), z.string().regex(/^[0-9a-f]{64}$/))
		.refine((drawn) => Object.keys(drawn).length > 0),
	mock: z.literal(true).optional()
});
const recording = z.object({
	version: z.literal(1),
	page: z.string().min(1),
	change: z.string().min(1),
	answers: z.record(z.string(), z.array(z.unknown()))
});
/** The lineage fields an approved manifest may carry; the manifest's own schema holds the same. */
export const lineageFields = {
	change: z.string().min(1).optional(),
	previous: z
		.array(
			z.object({ revision: oid, approvalItem: z.string().min(1), change: z.string().optional() })
		)
		.optional()
};
const earlierApproval = z.object({
	revision: oid,
	approvalItem: z.string().min(1),
	...lineageFields
});
const pendingPath = (canvas: string) => 'designs/' + canvas + '/change.json';

const boardPath = (canvas: string, file: string) => 'designs/' + canvas + '/' + file;
const drawingOf = (html: string) => createHash('sha256').update(html).digest('hex');

/**
 * Keep what a change run drew beside its canvas, so its review and approval can name the change.
 * The record names each artboard file as it was just written; drawn again, it no longer holds.
 */
export async function writePendingChange(
	root: string,
	canvas: string,
	pending: Omit<PendingChange, 'drawn'>,
	files: string[]
): Promise<void> {
	const drawn: PendingChange['drawn'] = {};
	for (const file of files)
		drawn[file] = drawingOf(await readFile(join(root, boardPath(canvas, file)), 'utf8'));
	const text = JSON.stringify(pendingChange.parse({ ...pending, drawn }), null, '\t') + '\n';
	await writeFile(join(root, pendingPath(canvas)), text);
}

/**
 * What an approval adds to the saved design: the change it approves and the approvals before it,
 * newest first. A canvas drawn in mock mode is refused. Saving one approval twice changes nothing.
 */
export async function approvalLineage(
	saved: string,
	reviewed: { tree: CommitTreeAdapter; canvas: string; page: string }
): Promise<ApprovalLineage> {
	const { tree, canvas, page } = reviewed;
	const pending = await pendingAt(tree, canvas);
	if (pending?.mock)
		throw new ExpectedCliError(
			'A mock drawing cannot be approved. Draw ' + page + ' with a model first.'
		);
	const stored = await readFile(saved, 'utf8').catch(() => undefined);
	const earlier = stored ? earlierApproval.safeParse(JSON.parse(stored)).data : undefined;
	if (!earlier) return {};
	if (earlier.revision === tree.revision)
		return { change: earlier.change, previous: earlier.previous };
	const asked = pending?.page === page && pending.base.revision === earlier.revision;
	const previous = lineageWith(earlier);
	return asked ? { change: pending.change, previous } : { previous };
}

/** The approvals so far with the one being replaced put first. @pure */
function lineageWith(earlier: z.output<typeof earlierApproval>) {
	const { revision, approvalItem, change, previous = [] } = earlier;
	return [change ? { revision, approvalItem, change } : { revision, approvalItem }, ...previous];
}

/**
 * The pending change committed beside a canvas at the reviewed revision, if a run left one and
 * every artboard it drew is still as it drew it. A record of a replaced drawing is no change.
 */
async function pendingAt(tree: CommitTreeAdapter, canvas: string) {
	const stored = await tree.read(pendingPath(canvas)).catch(() => undefined);
	const pending = stored ? pendingChange.safeParse(JSON.parse(stored)).data : undefined;
	if (!pending) return undefined;
	for (const [file, drawing] of Object.entries(pending.drawn)) {
		const html = await tree.read(boardPath(canvas, file)).catch(() => undefined);
		if (html === undefined || drawingOf(html) !== drawing) return undefined;
	}
	return pending;
}

/** The switch build and plan share: no model is called and nothing is spent. */
export const mockDesign = (options: { mock?: boolean }): boolean =>
	options.mock === true || process.env.HARNESS_BUILD_MOCK === '1';

/** The recorded answers a mock run replays; they must be of this page and this change. */
export async function readRecording(page: string, change: string): Promise<Recording> {
	const path = process.env.HARNESS_DESIGN_RECORDING;
	if (!path)
		throw new ExpectedCliError(
			'A mock design change replays recorded answers: set HARNESS_DESIGN_RECORDING to the recording.json of an earlier run.'
		);
	const read = recording.safeParse(JSON.parse(await readFile(path, 'utf8').catch(() => 'null')));
	if (!read.success)
		throw new ExpectedCliError('No design recording could be read at ' + path + '.');
	if (read.data.page !== page || read.data.change !== change)
		throw new ExpectedCliError(
			'The recording at ' + path + ' is of another page or change: ' + read.data.change
		);
	return read.data;
}

/** Stands in for the provider: each call returns the next recorded answer of one artboard. */
export function recordedCall(answers: unknown[], path: string): NonNullable<DrawSession['call']> {
	const left = [...answers];
	return () => {
		const data = left.shift();
		if (data === undefined || data === null)
			return Promise.reject(new Error('MOCK: no recorded answer is left for ' + path + '.'));
		console.error('MOCK design answer for ' + path + ': no model is called.');
		return Promise.resolve({ costUsd: 0, data });
	};
}

/** Every answer the models gave for one artboard, in order; a call that failed is kept as null. */
export async function recordedAnswers(run: string, stage: string): Promise<unknown[]> {
	const answers: unknown[] = [];
	for (let n = 1; ; n++) {
		const step = await readFile(join(run, 'step-' + stage + '-' + n + '.json'), 'utf8').catch(
			() => undefined
		);
		if (step === undefined) return answers;
		answers.push((JSON.parse(step) as { output?: unknown }).output ?? null);
	}
}

/** Keep a run's answers as a recording a later mock run can replay. */
export const writeRecording = (run: string, record: Omit<Recording, 'version'>): Promise<void> =>
	writeFile(
		join(run, 'recording.json'),
		JSON.stringify({ version: 1, ...record }, null, '\t') + '\n'
	);
