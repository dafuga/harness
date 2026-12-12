// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { mediaFacts } from '../../../utils/verification-evidence/mediaFacts';
import { reviewedVisualEntry } from './factoryRunUiChecklist';
import { pinnedFile, type buildDesign } from './uiBuildDesign';
import type { readUiVisualFixture } from './factoryRunUiVisualFixture';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const shot = z.strictObject({
	width: z.number().int(),
	height: z.number().int(),
	path: z.string(),
	sha256: digest
});
const result = z.strictObject({
	ok: z.literal(true),
	passed: z.literal(true),
	part: z.string(),
	target: z.string(),
	planSha256: digest,
	codeSha256: digest,
	rowSha256: digest,
	screenshots: z.array(shot).min(2).max(3)
});
const sum = (text: string) => createHash('sha256').update(text).digest('hex');

function invalid(): never {
	throw Object.assign(new Error('Invalid UI tester evidence.'), { code: 'PART_REVIEW_FAILED' });
}

function capture(outDir: string, dir: string, input: z.infer<typeof shot>, size: number[]) {
	const { width, height, path, sha256 } = input;
	if (width !== size[0] || height !== size[1] || path !== join(outDir, dir, width + '.png'))
		invalid();
	const folder = join(realpathSync(outDir), dir);
	if (!lstatSync(folder).isDirectory()) invalid();
	const bytes = pinnedFile(folder, width + '.png', 8 * 1024 * 1024, sha256);
	const facts = mediaFacts(bytes, 'image/png');
	if (!isDeepStrictEqual(facts, { kind: 'image', width, height })) invalid();
	return { width, height, sha256, png: bytes.toString('base64') };
}

function snapshots(
	outDir: string,
	test: z.infer<typeof result>,
	populated: boolean,
	dirs: Set<string>
) {
	const { part, target, screenshots } = test;
	const sizes = populated
		? [
				[1440, 900],
				[768, 1024],
				[390, 844]
			]
		: [
				[1440, 844],
				[390, 844]
			];
	const state = populated ? 'populated' : 'unpopulated';
	const dir = relative(outDir, screenshots[0].path).split('/')[0];
	if (!/^part-[a-zA-Z0-9]{6}$/.test(dir) || dirs.has(dir) || screenshots.length !== sizes.length)
		invalid();
	const shots = screenshots.map((s, i) => ({
		part,
		target,
		state,
		...capture(outDir, dir, s, sizes[i])
	}));
	dirs.add(dir);
	return shots;
}

/** Keep test-only values and trusted callbacks out of the public bag and recorded actions. */
export function publicFields(input: Record<string, unknown>) {
	const clean = { ...input };
	for (const key of [
		'candidate feedback',
		'navigation feedback',
		'repairFeedback',
		'candidateAttempt',
		'repaired',
		'uiTheme',
		'visual checklist',
		'navigation',
		'new target contracts',
		'uiCodeFacts',
		'uiEyeFacts',
		'visualFixture',
		'visualFixtureSha256',
		'visual fixture',
		'tested screenshots',
		'approved design',
		'target APIs',
		'part-tester-results'
	])
		delete clean[key];
	return clean;
}

function checkCandidate(
	evidence: Record<string, unknown>,
	index: number,
	test: z.infer<typeof result>
) {
	const rows = evidence['judge-rows'];
	const code = evidence['ui-part-code'];
	const row = Array.isArray(rows) ? rows[index] : undefined;
	if (
		test.part !== row?.part ||
		test.target !== row.target ||
		test.rowSha256 !== sum(JSON.stringify(row)) ||
		typeof code !== 'string' ||
		test.codeSha256 !== sum(code)
	)
		invalid();
}

/** Snapshot exactly the bytes issued by this run's tester. Never reopen paths from model facts. */
export function buildEye(
	outDir: string,
	design: ReturnType<typeof buildDesign>,
	fixture: ReturnType<typeof readUiVisualFixture> | undefined,
	evidence: Record<string, unknown>
) {
	// Resolve against the verified sheets before any action, never against request fields.
	const uiTheme = reviewedVisualEntry(design)?.theme;
	const testerFields = { visualFixture: fixture, uiTheme };
	const dirs = new Set<string>();
	const shots: ReturnType<typeof snapshots> = [];
	const results: Record<string, unknown>[] = [];
	function record(request: Record<string, unknown>, reply: Record<string, unknown>) {
		try {
			const test = result.parse(reply);
			const { part, target, ok, passed } = test;
			checkCandidate(evidence, results.length, test);
			if (
				part !== request.part ||
				target !== request.target ||
				test.planSha256 !== design.planSha256
			)
				invalid();
			shots.push(...snapshots(outDir, test, !!fixture, dirs));
			results.push({ part, target, ok, passed });
		} catch {
			invalid();
		}
	}
	function uiEyeFacts(facts: Record<string, unknown>) {
		const rows = evidence['judge-rows'];
		if (!Array.isArray(rows) || !rows.length || rows.length !== results.length) invalid();
		const trusted: Record<string, unknown> = { 'part-tester-results': results };
		for (const key of ['judge-rows', 'module-test-result', 'ui-part-code']) {
			if (!Object.hasOwn(evidence, key)) invalid();
			trusted[key] = evidence[key];
		}
		if (!isDeepStrictEqual(facts, trusted)) invalid();
		if (fixture) {
			const { visualFixtureSha256, designBindingSha256 } = fixture;
			trusted['visual fixture'] = { visualFixtureSha256, designBindingSha256 };
		}
		// A subsequent model rung must supply a fresh complete set of captures.
		trusted['part-tester-results'] = results.splice(0);
		return { ...trusted, 'approved design': design, 'tested screenshots': shots.splice(0) };
	}
	return { record, uiEyeFacts, testerFields };
}
