// Shared plan-state screenshot capture orchestrator for TestFactory live gates.
// Invokes the live render callback once per prepared module and applicable plan
// state with a distinct fixture, verifies each capture, and publishes index.json.
import {
	UI_SCREENSHOT_VIEWPORTS,
	gateUiScreenshotProofs,
	uiScreenshotBuildId,
	uiScreenshotProjectId,
	uiScreenshotTargetKind
} from './factoryRunUiScreenshotProof';
import type {
	UiScreenshotPublishedIndex,
	UiSkippedStateRecord
} from './factoryRunUiScreenshotProof.types';
import {
	buildStateFixture,
	failStateCapture,
	planStateEntries,
	resolveCaptureStates,
	resolveReachForTarget
} from './factoryRunUiStateCapturePlan';
import {
	selectTargetStates,
	verifyReachPixelDiff,
	verifyStateCapture
} from './factoryRunUiStateCaptureReuse';
import type {
	CaptureFailure,
	UiStateCaptureDeps,
	UiStateCaptureInput,
	UiStateRenderCallback,
	UiStatesBatchRenderCallback,
	VerifyCtx
} from './factoryRunUiStateCapture.types';

export type {
	UiStateCaptureDeps,
	UiStateCaptureInput,
	UiStateRenderCallback,
	UiStateRenderRequest,
	UiStatesBatchRenderCallback,
	UiStatesBatchRenderRequest
} from './factoryRunUiStateCapture.types';
export { resolveReachForTarget };

async function runBatchRenders(
	input: UiStateCaptureInput,
	ctx: VerifyCtx,
	renderBatch: UiStatesBatchRenderCallback,
	toRenderByTarget: Map<string, string[]>,
	entries: Map<string, Record<string, unknown>>,
	seenPaths: Set<string>,
	failures: CaptureFailure[]
): Promise<void> {
	await Promise.all(
		input.targets.map(async (target) => {
			const targetStates = toRenderByTarget.get(target.part) ?? [];
			if (!targetStates.length) return;
			const batch = targetStates.map((state) => ({
				state,
				visualFixture: buildStateFixture(input, target, state, entries)
			}));
			try {
				await renderBatch({
					root: input.root,
					outDir: input.outDir,
					target,
					states: batch,
					codeSha256: input.codeSha256,
					planSha256: input.planSha256,
					planCommit: input.planCommit,
					projectId: ctx.projectId,
					buildId: ctx.buildId,
					viewports: UI_SCREENSHOT_VIEWPORTS,
					inputs: input.testerInputs
				});
				for (const state of targetStates) verifyStateCapture(ctx, target, state, seenPaths);
			} catch (error) {
				const msg = error instanceof Error ? error.message : String(error);
				failures.push({ error, message: `[${target.part}] ${msg}` });
			}
		})
	);
}

async function runSingleRenders(
	input: UiStateCaptureInput,
	ctx: VerifyCtx,
	renderSingle: UiStateRenderCallback,
	toRenderByTarget: Map<string, string[]>,
	entries: Map<string, Record<string, unknown>>,
	seenPaths: Set<string>,
	failures: CaptureFailure[]
): Promise<void> {
	for (const target of input.targets) {
		for (const state of toRenderByTarget.get(target.part) ?? []) {
			try {
				await renderSingle({
					root: input.root,
					outDir: input.outDir,
					target,
					state,
					visualFixture: buildStateFixture(input, target, state, entries),
					codeSha256: input.codeSha256,
					planSha256: input.planSha256,
					planCommit: input.planCommit,
					projectId: ctx.projectId,
					buildId: ctx.buildId,
					viewports: UI_SCREENSHOT_VIEWPORTS,
					inputs: input.testerInputs
				});
				verifyStateCapture(ctx, target, state, seenPaths);
			} catch (error) {
				const msg = error instanceof Error ? error.message : String(error);
				failures.push({ error, message: `[${target.part} state=${state}] ${msg}` });
			}
		}
	}
}

function throwCaptureFailures(failures: CaptureFailure[]): void {
	if (failures.length === 1) throw failures[0].error;
	if (failures.length > 1) {
		const err = failures[0].error;
		const rawCode = err instanceof Error ? (err as { code?: unknown }).code : undefined;
		const firstCode = typeof rawCode === 'string' ? rawCode : 'TEST_FACTORY_FAILED';
		throw Object.assign(new Error(failures.map((f) => f.message).join(' ; ')), { code: firstCode });
	}
}

const PAGE_OWNED_SKIP_REASON = 'state owned by page (no child-distinct reach or fixtureProps)';

export function verifyPageOwnedSkipsCaptured(
	input: UiStateCaptureInput,
	published: UiScreenshotPublishedIndex,
	skippedStates: UiSkippedStateRecord[]
): void {
	const pageTargets = input.targets.filter((t) => uiScreenshotTargetKind(t.path) === 'page');
	for (const skip of skippedStates) {
		if (skip.reason !== PAGE_OWNED_SKIP_REASON) continue;
		const covered = pageTargets.some((page) => {
			const entries = published.entries.filter(
				(r) => r.targetId === page.part && r.target === page.path && r.state === skip.state
			);
			return UI_SCREENSHOT_VIEWPORTS.every((vp) => entries.some((r) => r.viewport === vp.name));
		});
		if (!covered) {
			failStateCapture(
				`Child ${skip.targetId} skipped state "${skip.state}" as page-owned, but no page target captured all ${UI_SCREENSHOT_VIEWPORTS.length} viewports for "${skip.state}"`
			);
		}
	}
}

/**
 * Render and verify every prepared module across all applicable plan states
 * at desktop/tablet/phone using a distinct plan fixture per state.
 */
export async function captureAndVerifyUiPlanStates(
	input: UiStateCaptureInput,
	deps: UiStateCaptureDeps = {}
): Promise<UiScreenshotPublishedIndex> {
	if (!input.targets.length) failStateCapture('Missing landed targets for screenshot proof');
	const states = resolveCaptureStates(input);
	if (typeof deps.renderState !== 'function' && typeof deps.renderStates !== 'function')
		failStateCapture('Missing live render callback for UI state capture');
	const { root, outDir, codeSha256, planSha256, planCommit, now } = input;
	const buildId = uiScreenshotBuildId({ planCommit, planSha256, codeSha256 });
	const projectId = uiScreenshotProjectId(root, input.projectId);
	const notBefore = input.notBefore ?? new Date();
	const entries = planStateEntries(input.plan);
	const seenPaths = new Set<string>();
	const ctx: VerifyCtx = { outDir, codeSha256, planSha256, buildId, projectId, now, notBefore };
	const { skippedStates, reusedStates, reusedStateKeys, applicableByTarget, toRenderByTarget } =
		selectTargetStates(input, ctx, states, entries, seenPaths);
	const failures: CaptureFailure[] = [];
	if (typeof deps.renderStates === 'function') {
		await runBatchRenders(input, ctx, deps.renderStates, toRenderByTarget, entries, seenPaths, failures);
	} else {
		await runSingleRenders(input, ctx, deps.renderState!, toRenderByTarget, entries, seenPaths, failures);
	}
	throwCaptureFailures(failures);
	const published = gateUiScreenshotProofs({
		root,
		outDir,
		targets: input.targets.map((target) => ({
			...target,
			states: applicableByTarget.get(target.part) ?? states
		})),
		codeSha256,
		planSha256,
		planCommit,
		projectId: input.projectId,
		planStates: states,
		now,
		notBefore,
		...(reusedStateKeys.size ? { reusedStateKeys } : {})
	});
	verifyPageOwnedSkipsCaptured(input, published, skippedStates);
	verifyReachPixelDiff(input, published, applicableByTarget, entries);
	return {
		...published,
		...(skippedStates.length ? { skippedStates } : {}),
		...(reusedStates.length ? { reusedStates } : {})
	};
}
