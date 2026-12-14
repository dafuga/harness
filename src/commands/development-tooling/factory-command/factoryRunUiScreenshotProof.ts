// Real Playwright screenshot proof for UI builds: one canonical viewport
// set, fail-closed verify (missing / mismatched / stale / missing plan state)
// and immutable artifact publication only after verification.
// Capture runs only on the configured remote render host; this module never invents a capture.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { mediaFacts } from '../../../utils/verification-evidence/mediaFacts';
import { isAllowedUiScreenshotHost } from './factoryRunUiPartHost';
import {
	UI_SCREENSHOT_HOST,
	UI_SCREENSHOT_VIEWPORTS,
	collectUiScreenshotProofs,
	uiScreenshotBuildId,
	uiScreenshotPlanStates,
	uiScreenshotProjectId,
	uiScreenshotTargetKind,
	uiScreenshotViewportForSize
} from './factoryRunUiScreenshotProofCollect';
import {
	UI_SCREENSHOT_INDEX_PATH,
	publishUiScreenshotIndex,
	uiScreenshotStateSegment
} from './factoryRunUiScreenshotProofPublish';
import type {
	UiScreenshotExpected,
	UiScreenshotGateInput,
	UiScreenshotRecord,
	UiScreenshotVerifyInput,
	UiScreenshotViewport,
	UiScreenshotViewportName
} from './factoryRunUiScreenshotProof.types';

export {
	UI_SCREENSHOT_HOST,
	UI_SCREENSHOT_INDEX_PATH,
	UI_SCREENSHOT_VIEWPORTS,
	collectUiScreenshotProofs,
	publishUiScreenshotIndex,
	uiScreenshotBuildId,
	uiScreenshotPlanStates,
	uiScreenshotProjectId,
	uiScreenshotStateSegment,
	uiScreenshotTargetKind,
	uiScreenshotViewportForSize
};
export type {
	UiScreenshotExpected,
	UiScreenshotGateInput,
	UiScreenshotPublishInput,
	UiScreenshotPublishedIndex,
	UiScreenshotRecord,
	UiScreenshotVerifyInput,
	UiScreenshotViewportName
} from './factoryRunUiScreenshotProof.types';

const SKEW_MS = 60_000;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const shaOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function fail(reason: string): never {
	throw Object.assign(new Error('TEST_FACTORY_FAILED: ' + reason), { code: 'TEST_FACTORY_FAILED' });
}

type CheckCtx = {
	expected: UiScreenshotExpected;
	outDir: string;
	viewport: UiScreenshotViewport;
	boundary: number;
	now: number;
};

function metaMatches(record: UiScreenshotRecord, ctx: CheckCtx) {
	const { expected, viewport } = ctx;
	return (
		record.codeSha256 === expected.codeSha256 &&
		record.planSha256 === expected.planSha256 &&
		record.buildId === expected.buildId &&
		record.projectId === expected.projectId &&
		record.targetKind === uiScreenshotTargetKind(expected.target) &&
		isAllowedUiScreenshotHost(record.capturedHost) &&
		record.width === viewport.width &&
		record.height === viewport.height
	);
}

function fileProblem(record: UiScreenshotRecord, outDir: string, viewport: UiScreenshotViewport) {
	if (!record.path || !/^[a-f0-9]{64}$/.test(record.sha256)) return 'mismatched';
	const absolute = record.path.startsWith('/') ? record.path : join(outDir, record.path);
	const rel = relative(outDir, absolute);
	if (!rel || rel.startsWith('..' + sep) || rel === '..') return 'mismatched';
	const stats = lstatSync(absolute, { throwIfNoEntry: false });
	if (!stats?.isFile() || stats.isSymbolicLink()) return 'missing';
	const bytes = readFileSync(absolute);
	if (shaOf(bytes) !== record.sha256) return 'mismatched';
	if (record.bytes && bytes.length !== record.bytes) return 'mismatched';
	const expected = { kind: 'image', width: viewport.width, height: viewport.height };
	return isDeepStrictEqual(mediaFacts(bytes, 'image/png'), expected) ? null : 'mismatched';
}

function candidateProblem(record: UiScreenshotRecord, ctx: CheckCtx): string | null {
	if (!metaMatches(record, ctx)) return 'mismatched';
	const captured = Date.parse(record.capturedAt);
	if (!Number.isFinite(captured)) return 'mismatched';
	if (captured < ctx.boundary || ctx.now - captured > MAX_AGE_MS || captured > ctx.now + SKEW_MS)
		return 'stale';
	return fileProblem(record, ctx.outDir, ctx.viewport);
}

function outDirBoundary(outDir: string, notBefore?: Date) {
	if (notBefore) return notBefore.getTime() - SKEW_MS;
	try {
		const stats = lstatSync(outDir);
		return Math.min(stats.birthtimeMs || Infinity, stats.mtimeMs) - SKEW_MS;
	} catch {
		return 0;
	}
}

function requiredStatesFor(expected: UiScreenshotExpected, mine: UiScreenshotRecord[]): string[] {
	const captured = mine.map((r) => r.state);
	if (expected.states !== undefined) {
		const declared = [...new Set(expected.states.map((s) => s.trim()).filter(Boolean))];
		if (!declared.length)
			fail('Missing screenshot proof for ' + expected.targetId + ' (no applicable plan states)');
		return declared.sort();
	}
	if (!mine.length)
		fail(
			'Missing screenshot proof for ' +
				expected.targetId +
				' (no capture for landed target ' +
				expected.target +
				')'
		);
	return [...new Set(captured)].sort();
}

function pickVerified(
	candidates: UiScreenshotRecord[],
	ctx: CheckCtx,
	label: string
): UiScreenshotRecord {
	if (!candidates.length) fail('Missing screenshot proof for ' + label);
	let problem: string | null = 'mismatched';
	for (const candidate of candidates) {
		problem = candidateProblem(candidate, ctx);
		if (!problem) {
			const absolute = candidate.path.startsWith('/')
				? candidate.path
				: join(ctx.outDir, candidate.path);
			return {
				...candidate,
				path: relative(ctx.outDir, absolute).split(sep).join('/'),
				bytes: readFileSync(absolute).length
			};
		}
	}
	const prefix = problem === 'stale' ? 'Stale' : problem === 'missing' ? 'Missing' : 'Mismatched';
	fail(prefix + ' screenshot proof for ' + label);
}

/**
 * Require a complete verified triple (desktop/tablet/phone) per landed
 * target and required plan state. Missing, mismatched and stale proofs fail
 * closed with TEST_FACTORY_FAILED naming the problem kind.
 */
export function verifyUiScreenshotProofs(input: UiScreenshotVerifyInput): UiScreenshotRecord[] {
	const now = (input.now ?? new Date()).getTime();
	const boundary = outDirBoundary(input.outDir, input.notBefore);
	const records = collectUiScreenshotProofs(input.outDir);
	const verified: UiScreenshotRecord[] = [];
	for (const expected of input.expected) {
		const mine = records.filter(
			(r) => r.targetId === expected.targetId && r.target === expected.target
		);
		for (const state of requiredStatesFor(expected, mine)) {
			const stateBoundary = input.reusedStateKeys?.has(`${expected.targetId}:${state}`) ? 0 : boundary;
			for (const viewport of UI_SCREENSHOT_VIEWPORTS) {
				const label = expected.targetId + ' ' + state + ' ' + viewport.name;
				const candidates = mine.filter((r) => r.state === state && r.viewport === viewport.name);
				const ctx = { expected, outDir: input.outDir, viewport, boundary: stateBoundary, now };
				verified.push(pickVerified(candidates, ctx, label));
			}
		}
	}
	const order = new Map(UI_SCREENSHOT_VIEWPORTS.map((v, i) => [v.name, i]));
	return verified.sort(
		(a, b) =>
			a.targetId.localeCompare(b.targetId) ||
			a.state.localeCompare(b.state) ||
			(order.get(a.viewport as UiScreenshotViewportName) ?? 9) -
				(order.get(b.viewport as UiScreenshotViewportName) ?? 9)
	);
}

/** Verify all landed UI targets against plan states at desktop/tablet/phone and publish index.json. */
export function gateUiScreenshotProofs(input: UiScreenshotGateInput) {
	const buildId = uiScreenshotBuildId({
		planCommit: input.planCommit,
		planSha256: input.planSha256,
		codeSha256: input.codeSha256
	});
	const projectId = uiScreenshotProjectId(input.root, input.projectId);
	const expected: UiScreenshotExpected[] = input.targets.map((row) => {
		const states = row.states ?? input.planStates;
		return {
			targetId: row.part,
			target: row.path,
			codeSha256: input.codeSha256,
			planSha256: input.planSha256,
			buildId,
			projectId,
			...(states !== undefined ? { states } : {})
		};
	});
	const records = verifyUiScreenshotProofs({
		outDir: input.outDir,
		expected,
		now: input.now,
		notBefore: input.notBefore,
		reusedStateKeys: input.reusedStateKeys
	});
	const envRunId = process.env.TRACKER_RUN_ID?.trim();
	const runId = input.runId ?? (envRunId || undefined);
	return publishUiScreenshotIndex({
		outDir: input.outDir,
		records,
		buildId,
		projectId,
		now: input.now,
		replaceSameRun: true,
		...(runId ? { runId } : {})
	});
}
