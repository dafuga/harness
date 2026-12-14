import type {
	ExplorerCapture,
	ExplorerSide
} from '$reports/models/explorer-ui/ExplorerEvidence.types';
import type { ExplorerProof, ProofQuery } from './hubProof.types';

const viewportRank: Record<string, number> = { desktop: 0, tablet: 1, phone: 2, mobile: 3 };
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const commitPattern = /^[a-f0-9]{40}$/;
const sha256Pattern = /^[a-f0-9]{64}$/;

/** True only when bytes begin with the 8-byte PNG file signature. */
export function isPngBytes(bytes: Uint8Array): boolean {
	return bytes.length >= pngSignature.length && pngSignature.every((v, i) => bytes[i] === v);
}

/** UTC ISO for a recorded timestamp, or null when the record names no readable instant. */
function utcAt(value: string): string | null {
	const time = Date.parse(value);
	return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/** True only for a passed, usable, stored PNG screenshot of running software (never mock/fixture). */
function isActualPngScreenshot(item: ExplorerCapture): boolean {
	const { capture } = item;
	if (capture.kind !== 'screenshot' || capture.status !== 'passed') return false;
	if (capture.mediaType !== 'image/png') return false;
	if (!item.usable || !capture.media) return false;
	return !capture.provenance || capture.provenance === 'actual-capture';
}

/** Returns the capture's build and revision only when it matches the side's expected revision. */
function verifiedBuild(
	item: ExplorerCapture,
	sideCommit: string
): { buildId: string; revision: string } | null {
	const server = item.capture.server;
	if (!server?.buildId || !commitPattern.test(server.revision)) return null;
	const expected = item.inheritedFrom ?? sideCommit;
	if (server.revision !== expected) return null;
	return { buildId: server.buildId, revision: server.revision };
}

interface ProofContext {
	query: ProofQuery;
	kind: ExplorerProof['kind'];
	side: ExplorerProof['side'];
	sideCommit: string;
	sideRecordId: string | null;
}

/**
 * The one proof an actual PNG capture can make for this list, or null when it makes none.
 * Mock/fixture captures, non-PNG captures, and captures whose revision does not match the
 * side's expected revision are excluded.
 */
function proofOf(ctx: ProofContext, item: ExplorerCapture): ExplorerProof | null {
	const { capture } = item;
	if (!isActualPngScreenshot(item) || !capture.viewport) return null;
	const build = verifiedBuild(item, ctx.sideCommit);
	if (!build || !sha256Pattern.test(capture.sha256)) return null;
	const capturedAt = utcAt(capture.capturedAt);
	const recordId = item.focused?.record ?? item.recordId ?? ctx.sideRecordId ?? '';
	if (!capturedAt || !recordId) return null;
	return {
		targetId: ctx.query.targetId,
		kind: ctx.kind,
		state: item.state,
		viewport: capture.viewport,
		buildId: build.buildId,
		revision: build.revision,
		capturedAt,
		sha256: capture.sha256,
		mediaType: 'image/png',
		scenarioId: item.scenario,
		evidenceId: capture.evidence,
		recordId,
		side: ctx.side,
		standing: item.standing,
		current: item.current,
		inheritedFrom: item.inheritedFrom,
		focused: Boolean(item.focused)
	};
}

function compareProofs(a: ExplorerProof, b: ExplorerProof): number {
	return (
		a.state.localeCompare(b.state) ||
		(viewportRank[a.viewport] ?? 9) - (viewportRank[b.viewport] ?? 9) ||
		a.viewport.localeCompare(b.viewport) ||
		a.buildId.localeCompare(b.buildId) ||
		b.capturedAt.localeCompare(a.capturedAt)
	);
}

export function newestProofs(proofs: ExplorerProof[]): ExplorerProof[] {
	const kept = new Map<string, ExplorerProof>();
	for (const proof of proofs) {
		const key = `${proof.side}\n${proof.state}\n${proof.buildId}\n${proof.viewport}`;
		const held = kept.get(key);
		if (!held || proof.capturedAt > held.capturedAt) kept.set(key, proof);
	}
	return [...kept.values()].sort(compareProofs);
}

export function sideProofs(
	query: ProofQuery,
	kind: ExplorerProof['kind'],
	side: ExplorerProof['side'],
	data: ExplorerSide | null
): ExplorerProof[] {
	if (!data) return [];
	const ctx: ProofContext = {
		query,
		kind,
		side,
		sideCommit: data.commit,
		sideRecordId: data.record?.id ?? null
	};
	return data.captures.flatMap((item) => {
		const proof = proofOf(ctx, item);
		return proof ? [proof] : [];
	});
}
