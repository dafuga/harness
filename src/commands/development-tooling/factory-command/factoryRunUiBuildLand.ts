// @harness-uid u_kw7hf3onif
import type { FactoryRunReceipt } from './factoryRun.types';
import type { DesignMatchPartReport } from './factoryRunUiDesignDiff.types';
import {
	ensureBuildPr,
	invokeHarnessLand,
	persistLandingIntoHubStore,
	runTrackerCli
} from './factoryRunUiBuildLandAdapters';

export interface BuildLandingSummary {
	status: 'landed' | 'needs-review' | 'skipped-local';
	needsReview: boolean;
	branch?: string;
	prNumber?: number;
	prUrl?: string;
	reason: string;
	reviewSummary: string;
	manualLandCommand?: string;
	recordedAt: string;
}

export interface BuildLandingDeps {
	ensurePr?: (
		branch: string,
		title: string,
		body: string
	) => { number: number; url: string } | null;
	runHarnessLand?: (prNumber: number, item?: string) => { ok: boolean; output: string };
	postTrackerNote?: (item: string, text: string) => boolean;
	markTrackerNeedsReview?: (item: string, summary: string) => boolean;
}

const formatSec = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;

/** Builds a concise per-part review summary (%, rounds, diffs, model, test status). */
export function buildReviewSummary(
	receipt: FactoryRunReceipt,
	branch?: string,
	prNumber?: number
): string {
	const parts = receipt.designMatch ?? [];
	const testsOk = receipt.status === 'passed';
	const header =
		`Build status: ${testsOk ? 'unit tests passed' : `failed at ${receipt.stoppedAt ?? 'tests'}`}` +
		(branch ? ` · branch ${branch}` : '') +
		(prNumber ? ` · PR #${prNumber}` : '');
	const rows = parts.map((p) => {
		const rounds = p.rounds
			.map((r) => `R${r.round} ${r.matchPercent.toFixed(1)}% (${formatSec(r.elapsedMs)})`)
			.join(' -> ');
		const lastDiff = p.rounds[p.rounds.length - 1]?.summary ?? '';
		const tail = lastDiff ? ` | ${lastDiff.slice(0, 140)}` : '';
		return `- ${p.part} [${p.model}]: ${p.finalMatchPercent.toFixed(1)}% (target ${p.targetPercent}%, ${p.status}) | ${rounds}${tail}`;
	});
	return [header, ...rows].join('\n');
}

/** Returns true only when all unit tests passed AND every design-matched part met its target %. */
export function canAutoLandBuild(receipt: FactoryRunReceipt): { ok: boolean; reason: string } {
	if (receipt.status !== 'passed') {
		return { ok: false, reason: `Build or unit tests failed (${receipt.stoppedAt ?? 'failed'}).` };
	}
	const below = (receipt.designMatch ?? []).filter((p) => p.status !== 'matched');
	if (below.length) {
		const detail = below
			.map((p) => `${p.part} ${p.finalMatchPercent.toFixed(1)}% < ${p.targetPercent}%`)
			.join(', ');
		return { ok: false, reason: `Design match below target after max rounds: ${detail}.` };
	}
	return { ok: true, reason: 'All parts met design-match target and unit tests passed.' };
}

function recordNeedsReview(
	ctx: { root: string; item?: string; parts: DesignMatchPartReport[]; deps?: BuildLandingDeps },
	summary: BuildLandingSummary
): BuildLandingSummary {
	if (ctx.item) {
		const note = `Needs review — build did not auto-land:\n${summary.reason}\n${summary.reviewSummary}`;
		const post =
			ctx.deps?.postTrackerNote ?? ((id, text) => runTrackerCli(ctx.root, ['note', id, text]));
		const mark =
			ctx.deps?.markTrackerNeedsReview ??
			((id) => runTrackerCli(ctx.root, ['update', id, '--next-step', 'Needs review']));
		post(ctx.item, note);
		mark(ctx.item, summary.reviewSummary);
	}
	persistLandingIntoHubStore(ctx.root, ctx.parts, summary);
	return summary;
}

function buildManualLandCmd(prNumber: number, item?: string): string {
	const itemArg = item ? ` --item ${item}` : '';
	return `harness land ${prNumber}${itemArg} # optional: --accept-tolerances --skip-tests --by Daniel`;
}

function attemptAutoLand(ctx: {
	root: string;
	item?: string;
	branch?: string;
	pr: { number: number; url: string };
	gateReason: string;
	reviewSummary: string;
	parts: DesignMatchPartReport[];
	recordedAt: string;
	deps?: BuildLandingDeps;
}): BuildLandingSummary {
	const land = ctx.deps?.runHarnessLand ?? ((n, id) => invokeHarnessLand(ctx.root, n, id));
	const res = land(ctx.pr.number, ctx.item);
	if (res.ok) {
		const landed: BuildLandingSummary = {
			status: 'landed',
			needsReview: false,
			branch: ctx.branch,
			prNumber: ctx.pr.number,
			prUrl: ctx.pr.url,
			reason: ctx.gateReason,
			reviewSummary: ctx.reviewSummary,
			recordedAt: ctx.recordedAt
		};
		persistLandingIntoHubStore(ctx.root, ctx.parts, landed);
		return landed;
	}
	return recordNeedsReview(ctx, {
		status: 'needs-review',
		needsReview: true,
		branch: ctx.branch,
		prNumber: ctx.pr.number,
		prUrl: ctx.pr.url,
		reason: `Auto-land failed: ${res.output.slice(0, 160)}`,
		reviewSummary: ctx.reviewSummary,
		manualLandCommand: buildManualLandCmd(ctx.pr.number, ctx.item),
		recordedAt: ctx.recordedAt
	});
}

function skippedLocalSummary(
	gate: { ok: boolean; reason: string },
	branch: string | undefined,
	reviewSummary: string,
	recordedAt: string
): BuildLandingSummary {
	return {
		status: gate.ok ? 'skipped-local' : 'needs-review',
		needsReview: !gate.ok,
		branch,
		reason: gate.ok ? 'Skipped auto-land in mock/no-publish mode.' : gate.reason,
		reviewSummary,
		recordedAt
	};
}

function unlandedReason(gate: { ok: boolean; reason: string }): string {
	return gate.ok ? 'No PR available to auto-land; left on branch for review.' : gate.reason;
}

function resolvePrForBuild(ctx: {
	root: string;
	branch?: string;
	title: string;
	body: string;
	deps?: BuildLandingDeps;
}) {
	if (!ctx.branch) return null;
	const ensurePr = ctx.deps?.ensurePr ?? ((b, t, s) => ensureBuildPr(ctx.root, b, t, s));
	return ensurePr(ctx.branch, ctx.title, ctx.body);
}

function unlandedSummary(ctx: {
	gate: { ok: boolean; reason: string };
	branch?: string;
	item?: string;
	pr: { number: number; url: string } | null;
	reviewSummary: string;
	recordedAt: string;
}): BuildLandingSummary {
	return {
		status: 'needs-review',
		needsReview: true,
		branch: ctx.branch,
		prNumber: ctx.pr?.number,
		prUrl: ctx.pr?.url,
		reason: unlandedReason(ctx.gate),
		reviewSummary: ctx.reviewSummary,
		manualLandCommand: ctx.pr ? buildManualLandCmd(ctx.pr.number, ctx.item) : undefined,
		recordedAt: ctx.recordedAt
	};
}

/**
 * Post-build landing gate: auto-lands via `harness land <pr>` when every built part meets its
 * design-match target (90% default) and unit tests pass; otherwise leaves the PR open, posts
 * the review summary to Tracker + Hub, and marks it `needs review`.
 */
export function finalizeBuildLanding(input: {
	root: string;
	name: string;
	item?: string;
	mock: boolean;
	noPublish?: boolean;
	receipt: FactoryRunReceipt;
	deps?: BuildLandingDeps;
}): BuildLandingSummary {
	const { root, name, item, mock, noPublish, receipt, deps } = input;
	const branch = item ? `build/${item}` : undefined;
	const recordedAt = new Date().toISOString();
	const gate = canAutoLandBuild(receipt);
	const baseSummary = buildReviewSummary(receipt, branch);
	if (mock || noPublish) return skippedLocalSummary(gate, branch, baseSummary, recordedAt);

	const pr = resolvePrForBuild({
		root,
		branch,
		title: `feat: build ${name}`,
		body: baseSummary,
		deps
	});
	const reviewSummary = buildReviewSummary(receipt, branch, pr?.number);
	const parts = receipt.designMatch ?? [];
	if (gate.ok && pr) {
		return attemptAutoLand({
			root,
			item,
			branch,
			pr,
			gateReason: gate.reason,
			reviewSummary,
			parts,
			recordedAt,
			deps
		});
	}
	return recordNeedsReview(
		{ root, item, parts, deps },
		unlandedSummary({ gate, branch, item, pr, reviewSummary, recordedAt })
	);
}
