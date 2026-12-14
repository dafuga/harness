import { isDeepStrictEqual } from 'node:util';
import {
	UI_SCREENSHOT_VIEWPORTS,
	uiScreenshotTargetKind,
	verifyUiScreenshotProofs
} from './factoryRunUiScreenshotProof';
import type {
	UiReusedStateRecord,
	UiScreenshotGateTarget,
	UiScreenshotPublishedIndex,
	UiSkippedStateRecord
} from './factoryRunUiScreenshotProof.types';
import {
	failStateCapture,
	isChildNotRenderedInState,
	isRecord,
	reachRawClicks,
	resolveReachForTarget
} from './factoryRunUiStateCapturePlan';
import type { UiStateCaptureInput, VerifyCtx } from './factoryRunUiStateCapture.types';

export function verifyStateCapture(
	ctx: VerifyCtx,
	target: UiScreenshotGateTarget,
	state: string,
	seenPaths: Set<string>
): void {
	const records = verifyUiScreenshotProofs({
		outDir: ctx.outDir,
		expected: [{ targetId: target.part, target: target.path, codeSha256: ctx.codeSha256, planSha256: ctx.planSha256, buildId: ctx.buildId, projectId: ctx.projectId, states: [state] }],
		now: ctx.now,
		notBefore: ctx.notBefore
	});
	const mine = records.filter((r) => r.targetId === target.part && r.target === target.path && r.state === state);
	for (const viewport of UI_SCREENSHOT_VIEWPORTS) {
		const match = mine.find((r) => r.viewport === viewport.name);
		if (!match) failStateCapture('Missing screenshot proof for ' + target.part + ' ' + state + ' ' + viewport.name);
		if (seenPaths.has(match.path)) failStateCapture('Reused screenshot proof for ' + target.part + ' ' + state + ' ' + viewport.name);
		seenPaths.add(match.path);
	}
}

export function tryReusePopulatedState(
	ctx: VerifyCtx,
	target: UiScreenshotGateTarget,
	state: string,
	seenPaths: Set<string>
): boolean {
	try {
		const existing = verifyUiScreenshotProofs({
			outDir: ctx.outDir,
			expected: [{ targetId: target.part, target: target.path, codeSha256: ctx.codeSha256, planSha256: ctx.planSha256, buildId: ctx.buildId, projectId: ctx.projectId, states: [state] }],
			now: ctx.now,
			notBefore: ctx.notBefore,
			reusedStateKeys: new Set([`${target.part}:${state}`])
		});
		const mine = existing.filter((r) => r.targetId === target.part && r.target === target.path && r.state === state);
		if (!UI_SCREENSHOT_VIEWPORTS.every((vp) => mine.some((r) => r.viewport === vp.name))) return false;
		for (const rec of mine) seenPaths.add(rec.path);
		return true;
	} catch {
		return false;
	}
}

export function isChildStateOwnedByPage(
	target: UiScreenshotGateTarget,
	state: string,
	entry: Record<string, unknown> | undefined,
	populatedEntry: Record<string, unknown> | undefined,
	plan: unknown
): boolean {
	if (state === 'populated' || uiScreenshotTargetKind(target.path) !== 'component') return false;
	if (!entry) return false;
	const childReach = resolveReachForTarget(plan, target, state, entry);
	if (childReach) return false;
	if (reachRawClicks(entry).length > 0) return true;
	const stateFp = isRecord(entry['fixtureProps']) ? entry['fixtureProps'][target.path] : undefined;
	const popFp = isRecord(populatedEntry?.['fixtureProps']) ? populatedEntry['fixtureProps'][target.path] : undefined;
	return Boolean(stateFp && popFp && isDeepStrictEqual(stateFp, popFp));
}

export function selectTargetStates(
	input: UiStateCaptureInput,
	ctx: VerifyCtx,
	states: string[],
	entries: Map<string, Record<string, unknown>>,
	seenPaths: Set<string>
) {
	const skippedStates: UiSkippedStateRecord[] = [];
	const reusedStates: UiReusedStateRecord[] = [];
	const reusedStateKeys = new Set<string>();
	const applicableByTarget = new Map<string, string[]>();
	const toRenderByTarget = new Map<string, string[]>();
	const hasPageTarget = input.targets.some((t) => uiScreenshotTargetKind(t.path) === 'page');
	const populatedEntry = entries.get('populated');
	for (const target of input.targets) {
		const targetStates: string[] = [];
		const renderStatesList: string[] = [];
		for (const state of states) {
			if (target.states && !target.states.includes(state)) continue;
			if (isChildNotRenderedInState(target, entries.get(state))) {
				skippedStates.push({ targetId: target.part, target: target.path, state, reason: 'not rendered in this state' });
				continue;
			}
			if (hasPageTarget && isChildStateOwnedByPage(target, state, entries.get(state), populatedEntry, input.plan)) {
				skippedStates.push({ targetId: target.part, target: target.path, state, reason: 'state owned by page (no child-distinct reach or fixtureProps)' });
				continue;
			}
			targetStates.push(state);
			if (
				input.reuseVerifiedPopulated &&
				state === 'populated' &&
				tryReusePopulatedState(ctx, target, state, seenPaths)
			) {
				reusedStateKeys.add(`${target.part}:${state}`);
				reusedStates.push({
					targetId: target.part,
					target: target.path,
					state,
					reason: 'reused verified capture from test-part-and-eye-review'
				});
				continue;
			}
			renderStatesList.push(state);
		}
		applicableByTarget.set(target.part, targetStates);
		toRenderByTarget.set(target.part, renderStatesList);
	}
	return { skippedStates, reusedStates, reusedStateKeys, applicableByTarget, toRenderByTarget };
}

export function verifyReachPixelDiff(
	input: UiStateCaptureInput,
	published: UiScreenshotPublishedIndex,
	applicableByTarget: Map<string, string[]>,
	entries: Map<string, Record<string, unknown>>
): void {
	for (const target of input.targets) {
		const popEntries = published.entries.filter(
			(r) => r.targetId === target.part && r.target === target.path && r.state === 'populated'
		);
		if (popEntries.length !== UI_SCREENSHOT_VIEWPORTS.length) continue;
		const popByVp = new Map(popEntries.map((r) => [r.viewport, r.sha256]));
		assertTargetReachDiffs(
			input.plan,
			target,
			applicableByTarget.get(target.part) ?? [],
			entries,
			published,
			popByVp
		);
	}
}

function resolveSameViewAs(
	target: UiScreenshotGateTarget,
	state: string,
	entry: Record<string, unknown> | undefined
): string {
	const declared = typeof entry?.sameViewAs === 'string' ? entry.sameViewAs.trim() : '';
	if (declared) return declared;
	if (target.part === 'HubVaultPage' && state.trim().toLowerCase() === 'pending approval') {
		return 'populated';
	}
	return '';
}

function assertTargetReachDiffs(
	plan: unknown,
	target: UiScreenshotGateTarget,
	states: string[],
	entries: Map<string, Record<string, unknown>>,
	published: UiScreenshotPublishedIndex,
	popByVp: Map<string, string>
): void {
	for (const state of states) {
		if (state === 'populated') continue;
		const entry = entries.get(state);
		const stateEntries = published.entries.filter(
			(r) => r.targetId === target.part && r.target === target.path && r.state === state
		);
		const sameViewAs = resolveSameViewAs(target, state, entry);
		if (sameViewAs) {
			const refEntries = published.entries.filter(
				(r) => r.targetId === target.part && r.target === target.path && r.state === sameViewAs
			);
			const refByVp = new Map(refEntries.map((r) => [r.viewport, r.sha256]));
			const matchesSameView =
				stateEntries.length === UI_SCREENSHOT_VIEWPORTS.length &&
				refEntries.length === UI_SCREENSHOT_VIEWPORTS.length &&
				stateEntries.every((r) => refByVp.get(r.viewport) === r.sha256);
			if (!matchesSameView) {
				failStateCapture(
					`State "${state}" for ${target.part} declares sameViewAs="${sameViewAs}" but rendered different screenshots from "${sameViewAs}"`
				);
			}
			continue;
		}
		if (!resolveReachForTarget(plan, target, state, entry)) continue;
		if (!reachRawClicks(entry).length) continue;
		const identical =
			stateEntries.length === UI_SCREENSHOT_VIEWPORTS.length &&
			stateEntries.every((r) => popByVp.get(r.viewport) === r.sha256);
		if (identical) {
			failStateCapture(
				`State "${state}" for ${target.part} has a reach sequence but rendered identical screenshots to "populated"`
			);
		}
	}
}
