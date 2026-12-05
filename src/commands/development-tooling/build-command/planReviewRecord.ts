// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { z } from 'zod';
import { planMarksPath } from './componentRegistryPlan';

/** Which tracker ask carries a plan's review, and the published plan and marks it showed. */
const review = z.object({
	schemaVersion: z.literal(1),
	item: z.string().min(1),
	question: z.string(),
	commit: z.string().regex(/^[0-9a-f]{40,64}$/),
	marks: z.string().nullable()
});

/** Where a plan run keeps its review record, beside its `run.json`. */
export const planReviewPath = (folder: string) => posix.join(folder, 'review.json');

/**
 * Pure: the review question of a plan, versioned by the commit that published it and the digest
 * of its marks, so a plan marked again asks again.
 */
export function planReviewQuestion(commit: string, marks: string | null) {
	const version = createHash('sha256')
		.update(`${commit}\n${marks ?? ''}`)
		.digest('hex');
	return `Review the plan (${version.slice(0, 12)})?`;
}

/** The review record of a plan run; undefined for a plan never sent for review. */
export async function readPlanReview(root: string, folder: string) {
	const text = await readFile(join(root, planReviewPath(folder)), 'utf8').catch(() => undefined);
	if (text === undefined) return undefined;
	const parsed = review.safeParse(JSON.parse(text));
	return parsed.success ? parsed.data : undefined;
}

export async function writePlanReview(
	root: string,
	folder: string,
	record: z.infer<typeof review>
) {
	await writeFile(join(root, planReviewPath(folder)), JSON.stringify(record, null, 2) + '\n');
}

/** The SHA-256 of the marks file a plan run holds now, or null when it holds none. */
export async function planMarksDigest(root: string, folder: string) {
	const text = await readFile(join(root, planMarksPath(folder))).catch(() => undefined);
	return text ? createHash('sha256').update(text).digest('hex') : null;
}

/** The commit `publishRun` wrote the plan to, from the run's `publication.json`. */
export async function planPublication(root: string, folder: string) {
	const text = await readFile(join(root, folder, 'publication.json'), 'utf8').catch(() => '{}');
	const commit = (JSON.parse(text) as { commit?: unknown }).commit;
	return typeof commit === 'string' && /^[0-9a-f]{40,64}$/.test(commit) ? commit : undefined;
}
