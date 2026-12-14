import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { FactoryRunStepReceipt } from './factoryRun.types';
import { buildStateFixtureJudgeSection } from './factoryRunUiEyeGuidance';
import { buildJudgeVisionPromptSection, readVerifiedImage } from './factoryRunUiJudgeImages';
import type { JudgeImageProofEntry } from './factoryRunUiJudgeImages.types';
import type {
	StateJudgeBatch,
	StateJudgeDuplicateAlias,
	StateJudgeStateRef
} from './factoryRunUiStateJudge.types';
import {
	classifyDuplicateAlias,
	detectMissingStateSignalPlanFault,
	isHostOwnedCloseOrExpectedReturn,
	type PlanStateWithReach
} from './factoryRunUiStateJudgeClassify';
import type { UiFilterRule } from './uiWiringFilterRules';
import type { ComponentSlotMap } from './uiWiringSlotMap';

export const MAX_STATES_PER_JUDGE_CALL = 4;

const VIEWPORT_ORDER: Record<string, number> = { desktop: 0, tablet: 1, phone: 2 };

type ProofIndexEntry = {
	targetId?: string;
	part?: string;
	target?: string;
	state?: string;
	viewport?: string;
	path?: string;
	sha256?: string;
};

export function stateKey(part: string, state: string): string {
	return `${part}::${state}`;
}

/**
 * Extract (part, state) pairs and image sha256s already reviewed in test-part-and-eye-review.
 * When expectedCodeSha256 is supplied, prior receipts for an older/mismatched codeSha256 are ignored
 * so a stale parent version can never shadow a newer accepted build.
 */
export function extractPriorEyeReviewCoverage(
	receipts: readonly FactoryRunStepReceipt[],
	expectedCodeSha256?: string
): {
	alreadyReviewed: Set<string>;
	priorShas: Map<string, string>;
} {
	const alreadyReviewed = new Set<string>();
	const priorShas = new Map<string, string>();
	for (let i = receipts.length - 1; i >= 0; i--) {
		const r = receipts[i];
		if (r.stepId !== 'test-part-and-eye-review' || r.status !== 'passed' || !r.judgeImageProof) continue;
		if (expectedCodeSha256 && r.codeSha256 !== expectedCodeSha256) continue;
		for (const img of r.judgeImageProof.images) {
			alreadyReviewed.add(stateKey(img.part, img.state));
			if (img.sha256 && !priorShas.has(img.sha256)) {
				priorShas.set(img.sha256, `${img.part}/${img.state}/${img.viewport}`);
			}
		}
		break;
	}
	return { alreadyReviewed, priorShas };
}

function resolveArtifactPath(outDir: string, relPath: string): { path: string; preferFull: boolean } {
	const tryWithFull = (base: string) => {
		const full = base.replace(/\.png$/i, '-full.png');
		if (full !== base && existsSync(full)) return { path: full, preferFull: true };
		return existsSync(base) ? { path: base, preferFull: false } : null;
	};
	return (
		tryWithFull(resolve(outDir, relPath)) ??
		tryWithFull(resolve(outDir, 'proof-artifacts', relPath)) ??
		{ path: resolve(outDir, relPath), preferFull: false }
	);
}

/** Plan sequential batches (<= 4 states each) of all captured states not yet reviewed, deduplicated by sha256. */
export function planStateJudgeBatches(opts: {
	outDir: string;
	indexPath?: string;
	alreadyReviewed?: ReadonlySet<string>;
	priorShas?: ReadonlyMap<string, string>;
}): { allCapturedStates: StateJudgeStateRef[]; batches: StateJudgeBatch[] } {
	const indexPath = opts.indexPath ?? join(opts.outDir, 'proof-artifacts', 'index.json');
	if (!existsSync(indexPath)) {
		throw Object.assign(
			new Error(`EYE_REVIEW_NO_IMAGES: Missing run-test-factory proof index at ${indexPath}`),
			{ code: 'EYE_REVIEW_NO_IMAGES' }
		);
	}
	const parsed = JSON.parse(readFileSync(indexPath, 'utf8')) as { entries?: ProofIndexEntry[] };
	const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
	if (!entries.length) {
		throw Object.assign(
			new Error(`EYE_REVIEW_NO_IMAGES: Empty run-test-factory proof index at ${indexPath}`),
			{ code: 'EYE_REVIEW_NO_IMAGES' }
		);
	}

	const grouped = new Map<string, { ref: StateJudgeStateRef; shots: ProofIndexEntry[] }>();
	for (const e of entries) {
		const part = String(e.targetId ?? e.part ?? '').trim();
		const state = String(e.state ?? '').trim();
		const target = String(e.target ?? '').trim();
		if (!part || !state) continue;
		const k = stateKey(part, state);
		if (!grouped.has(k)) grouped.set(k, { ref: { part, state, target }, shots: [] });
		grouped.get(k)!.shots.push(e);
	}

	const sortedGroups = [...grouped.values()].sort(
		(a, b) => a.ref.part.localeCompare(b.ref.part) || a.ref.state.localeCompare(b.ref.state)
	);
	const allCapturedStates = sortedGroups.map((g) => g.ref);
	const seenSha = new Map<string, string>(opts.priorShas ?? []);
	// Seed seenSha with any already-reviewed states from proof-artifacts/index.json too
	for (const group of sortedGroups) {
		if (!opts.alreadyReviewed?.has(stateKey(group.ref.part, group.ref.state))) continue;
		for (const shot of group.shots) {
			if (shot.sha256 && !seenSha.has(shot.sha256)) {
				seenSha.set(shot.sha256, `${group.ref.part}/${group.ref.state}/${shot.viewport ?? 'unknown'}`);
			}
		}
	}

	const unreviewed = sortedGroups.filter((g) => !opts.alreadyReviewed?.has(stateKey(g.ref.part, g.ref.state)));
	const batches: StateJudgeBatch[] = [];
	for (let i = 0; i < unreviewed.length; i += MAX_STATES_PER_JUDGE_CALL) {
		const slice = unreviewed.slice(i, i + MAX_STATES_PER_JUDGE_CALL);
		const images: JudgeImageProofEntry[] = [];
		const duplicateAliases: StateJudgeDuplicateAlias[] = [];
		for (const group of slice) {
			const shots = [...group.shots].sort(
				(a, b) => (VIEWPORT_ORDER[a.viewport ?? ''] ?? 9) - (VIEWPORT_ORDER[b.viewport ?? ''] ?? 9)
			);
			for (const shot of shots) {
				const viewport = String(shot.viewport ?? 'unknown');
				const sha = typeof shot.sha256 === 'string' ? shot.sha256 : '';
				if (sha && seenSha.has(sha)) {
					duplicateAliases.push({
						part: group.ref.part,
						state: group.ref.state,
						viewport,
						sha256: sha,
						identicalTo: seenSha.get(sha)!
					});
					continue;
				}
				const resolved = resolveArtifactPath(opts.outDir, String(shot.path ?? ''));
				const verified = readVerifiedImage(resolved.path, resolved.preferFull ? undefined : sha || undefined, {
					viewport,
					kind: 'viewport',
					part: group.ref.part,
					state: group.ref.state
				});
				images.push(verified);
				const originLabel = `${group.ref.part}/${group.ref.state}/${viewport}`;
				if (sha) seenSha.set(sha, originLabel);
				if (verified.sha256 && !seenSha.has(verified.sha256)) seenSha.set(verified.sha256, originLabel);
			}
		}
		batches.push({
			batchIndex: batches.length,
			states: slice.map((g) => g.ref),
			images,
			duplicateAliases
		});
	}
	return { allCapturedStates, batches };
}

/** Build the multimodal eye-review prompt for one batch of up to 4 captured states. */
export function buildStateJudgeBatchPrompt(opts: {
	batch: StateJudgeBatch;
	states?: readonly PlanStateWithReach[];
	slotMaps?: readonly ComponentSlotMap[];
	filterRules?: readonly UiFilterRule[];
	coordinatorFindings?: string;
}): string {
	const { batch, states, slotMaps, filterRules, coordinatorFindings } = opts;
	const stateNames = batch.states.map((s) => `${s.part}:${s.state}`).join(', ');
	const classified = batch.duplicateAliases.map((d) => ({ d, cls: classifyDuplicateAlias(d, states, { slotMaps, filterRules }) }));
	const hasBuilderCheck = classified.some((x) => x.cls.kind === 'builder-fault');
	const lines: string[] = [
		`Multi-state eye review batch #${batch.batchIndex + 1} covering states: ${stateNames}.`,
		'Inspect EVERY attached screenshot (desktop, tablet, phone) and EVERY pixel-identical alias below against each state\'s planned fixtureProps and "shows" description.',
		`Fail with structured visualFailures whenever a state shows broken layout, clipped/cropped controls or text, missing planned UI for that state, raw lowercase/underscore status words${hasBuilderCheck ? ', or a state marked [BUILDER FAULT CHECK] whose props/clicks differ but rendered pixels are identical' : ''}.`
	];
	for (const ref of batch.states) {
		const sec = buildStateFixtureJudgeSection(states, slotMaps, ref.state);
		if (sec) lines.push(sec);
		const entry = states?.find((s) => s.name === ref.state);
		const hostClose = isHostOwnedCloseOrExpectedReturn(entry);
		if (hostClose) lines.push(`NOTE for ${ref.part} state="${ref.state}" [EXPECTED SAME — NOT A FAULT]: ${hostClose}. Do NOT fail this state for remaining open or looking identical to populated.`);
		const planFault = detectMissingStateSignalPlanFault(entry);
		if (planFault) lines.push(`NOTE for ${ref.part} state="${ref.state}" [PLAN FAULT — NON-BLOCKING]: ${planFault}. Do NOT fail the builder for missing a state-specific error/loading/offline notice here.`);
	}
	if (classified.length) {
		lines.push(
			'PIXEL-IDENTICAL SCREENSHOTS (deduplicated by sha256 — NOT re-attached):',
			...classified.map(({ d, cls }) => {
				const tag = cls.kind === 'expected-same' ? '[EXPECTED SAME — NOT A FAULT]' : cls.kind === 'plan-fault' ? '[PLAN FAULT — NON-BLOCKING — DO NOT FAIL]' : '[BUILDER FAULT CHECK]';
				return `- ${tag} ${d.part} state="${d.state}" (${d.viewport}) is pixel-identical (sha256=${d.sha256.slice(0, 12)}) to ${d.identicalTo} (${cls.reason})`;
			})
		);
	}
	if (coordinatorFindings?.trim()) {
		lines.push(
			`Required by the coordinator (verify EVERY point below; fail with a structured visualFailure if any requirement is violated):\n${coordinatorFindings.trim()}`
		);
	}
	if (batch.images.length) {
		lines.push(buildJudgeVisionPromptSection(batch.images, []));
	}
	lines.push(
		`Return ONLY JSON matching { eyeReviewPassed: boolean, reviewedStates: string[], visibleDetails: string[], visualFailures: [{ part, state, viewport, selector, kind: "missing"|"wrong"|"layout"|"text", detail }] }. Include EVERY state in this batch (${batch.states.map((s) => s.state).join(', ')}) in reviewedStates, and include state and viewport in every visualFailure.`
	);
	return lines.filter(Boolean).join('\n\n');
}
