// Shared plan-state screenshot capture orchestrator for TestFactory live gates.
// Invokes the live render callback once per prepared module and applicable plan
// state with a distinct fixture, verifies each capture, and publishes index.json.
import {
	UI_SCREENSHOT_VIEWPORTS,
	gateUiScreenshotProofs,
	uiScreenshotBuildId,
	uiScreenshotPlanStates,
	uiScreenshotProjectId,
	uiScreenshotTargetKind,
	verifyUiScreenshotProofs
} from './factoryRunUiScreenshotProof';
import type {
	UiReusedStateRecord,
	UiScreenshotGateTarget,
	UiScreenshotPublishedIndex,
	UiScreenshotViewport,
	UiSkippedStateRecord
} from './factoryRunUiScreenshotProof.types';

export type UiStateRenderRequest = {
	root: string;
	outDir: string;
	target: UiScreenshotGateTarget;
	state: string;
	visualFixture: Record<string, unknown>;
	codeSha256: string;
	planSha256: string;
	planCommit?: string;
	projectId: string;
	buildId: string;
	viewports: readonly UiScreenshotViewport[];
	inputs?: Record<string, unknown>;
};

export type UiStateRenderCallback = (request: UiStateRenderRequest) => Promise<unknown> | unknown;

export type UiStatesBatchRenderRequest = {
	root: string;
	outDir: string;
	target: UiScreenshotGateTarget;
	states: Array<{ state: string; visualFixture: Record<string, unknown> }>;
	codeSha256: string;
	planSha256: string;
	planCommit?: string;
	projectId: string;
	buildId: string;
	viewports: readonly UiScreenshotViewport[];
	inputs?: Record<string, unknown>;
};

export type UiStatesBatchRenderCallback = (
	request: UiStatesBatchRenderRequest
) => Promise<unknown> | unknown;

export type UiStateCaptureInput = {
	root: string;
	outDir: string;
	targets: UiScreenshotGateTarget[];
	codeSha256: string;
	planSha256: string;
	planCommit?: string;
	projectId?: string;
	plan?: unknown;
	planStates?: string[];
	visualFixture?: unknown;
	visualFixtures?: unknown;
	testerInputs?: Record<string, unknown>;
	now?: Date;
	notBefore?: Date;
	reuseVerifiedPopulated?: boolean;
};

export type UiStateCaptureDeps = {
	renderState?: UiStateRenderCallback;
	renderStates?: UiStatesBatchRenderCallback;
};

type VerifyCtx = {
	outDir: string;
	codeSha256: string;
	planSha256: string;
	buildId: string;
	projectId: string;
	now?: Date;
	notBefore: Date;
};

function fail(reason: string): never {
	throw Object.assign(new Error('TEST_FACTORY_FAILED: ' + reason), { code: 'TEST_FACTORY_FAILED' });
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function resolveStates(input: UiStateCaptureInput): string[] {
	const extracted =
		input.planStates ?? (input.plan !== undefined ? uiScreenshotPlanStates(input.plan) : undefined);
	if (extracted === undefined) return ['default'];
	const states = [...new Set(extracted.map((s) => s.trim()).filter(Boolean))].sort();
	if (!states.length) {
		const label = input.targets[0]?.part ?? 'target';
		fail('Missing screenshot proof for ' + label + ' (no applicable plan states)');
	}
	return states;
}

function planStateEntries(plan: unknown): Map<string, Record<string, unknown>> {
	const entries = new Map<string, Record<string, unknown>>();
	if (!isRecord(plan)) return entries;
	const raw = isRecord(plan['uiWiring']) ? plan['uiWiring']['states'] : plan['states'];
	if (!Array.isArray(raw)) return entries;
	for (const item of raw) {
		if (isRecord(item) && typeof item['name'] === 'string' && item['name'].trim()) {
			entries.set(item['name'].trim(), item);
		}
	}
	return entries;
}

function isChildNotRenderedInState(
	target: UiScreenshotGateTarget,
	entry: Record<string, unknown> | undefined
): boolean {
	if (uiScreenshotTargetKind(target.path) !== 'component') return false;
	if (!entry || !isRecord(entry['fixtureProps'])) return false;
	const props = entry['fixtureProps'][target.path];
	if (!isRecord(props)) return false;
	const values = Object.values(props);
	return values.length > 0 && values.every((v) => v === null || v === undefined);
}

function planBindings(plan: unknown): Array<{ selector: string; component: string }> {
	if (!isRecord(plan)) return [];
	const raw = isRecord(plan['uiWiring']) ? plan['uiWiring']['bindings'] : plan['bindings'];
	if (!Array.isArray(raw)) return [];
	return raw
		.filter((b): b is Record<string, unknown> => isRecord(b) && typeof b['selector'] === 'string' && typeof b['component'] === 'string')
		.map((b) => ({ selector: String(b['selector']), component: String(b['component']) }));
}

function bindingMatchesSelector(bindingSelector: string, targetSelector: string): boolean {
	const want = targetSelector.trim();
	if (!want) return false;
	if (bindingSelector.trim() === want) return true;
	return bindingSelector.split(',').some((part) => part.trim() === want);
}

/**
 * Determine whether a state's reach sequence applies to `target`.
 * - If any reach click selector is not owned by ANY component in uiWiring.bindings, fail loudly.
 * - Pages run reach steps for their own and child-owned selectors.
 * - Child components run reach steps ONLY when every click selector is owned by that component.
 */
export function resolveReachForTarget(
	plan: unknown,
	target: Pick<UiScreenshotGateTarget, 'part' | 'path'>,
	state: string,
	entry: Record<string, unknown> | undefined
): boolean {
	const reach = entry && isRecord(entry['reach']) ? entry['reach'] : undefined;
	if (!reach) return false;
	const rawClicks = Array.isArray(reach['clicks'])
		? reach['clicks']
		: Array.isArray(reach['steps'])
			? reach['steps']
			: [];
	const selectors = rawClicks
		.filter((c): c is Record<string, unknown> => isRecord(c))
		.map((c) => (typeof c['selector'] === 'string' ? c['selector'] : typeof c['click'] === 'string' ? c['click'] : '').trim())
		.filter(Boolean);
	if (!selectors.length) return true;
	const bindings = planBindings(plan);
	if (!bindings.length) return true;
	const ownersPerSelector = selectors.map((sel) => ({
		sel,
		owners: [...new Set(bindings.filter((b) => bindingMatchesSelector(b.selector, sel)).map((b) => b.component))]
	}));
	for (const { sel, owners } of ownersPerSelector) {
		if (!owners.length) {
			fail(`State "${state}" reach click selector "${sel}" is not owned by any component in uiWiring.bindings`);
		}
	}
	if (uiScreenshotTargetKind(target.path) === 'page') return true;
	return ownersPerSelector.every(({ owners }) => owners.includes(target.path));
}

function buildStateFixture(
	input: UiStateCaptureInput,
	target: UiScreenshotGateTarget,
	state: string,
	entries: Map<string, Record<string, unknown>>
): Record<string, unknown> {
	const base = isRecord(input.visualFixture) ? input.visualFixture : {};
	const perState =
		isRecord(input.visualFixtures) && isRecord(input.visualFixtures[state])
			? input.visualFixtures[state]
			: {};
	const entry = entries.get(state);
	let planState: Record<string, unknown> | undefined;
	if (entry) {
		if (isRecord(entry['reach']) && !resolveReachForTarget(input.plan, target, state, entry)) {
			const { reach: _omitted, ...rest } = entry;
			planState = rest;
		} else {
			planState = { ...entry };
		}
	}
	return {
		...base,
		...perState,
		state,
		part: target.part,
		target: target.path,
		planSha256: input.planSha256,
		...(planState ? { planState } : {})
	};
}

function verifyStateCapture(
	ctx: VerifyCtx,
	target: UiScreenshotGateTarget,
	state: string,
	seenPaths: Set<string>
) {
	const records = verifyUiScreenshotProofs({
		outDir: ctx.outDir,
		expected: [
			{
				targetId: target.part,
				target: target.path,
				codeSha256: ctx.codeSha256,
				planSha256: ctx.planSha256,
				buildId: ctx.buildId,
				projectId: ctx.projectId,
				states: [state]
			}
		],
		now: ctx.now,
		notBefore: ctx.notBefore
	});
	const mine = records.filter(
		(r) => r.targetId === target.part && r.target === target.path && r.state === state
	);
	for (const viewport of UI_SCREENSHOT_VIEWPORTS) {
		const match = mine.find((r) => r.viewport === viewport.name);
		if (!match)
			fail('Missing screenshot proof for ' + target.part + ' ' + state + ' ' + viewport.name);
		if (seenPaths.has(match.path))
			fail('Reused screenshot proof for ' + target.part + ' ' + state + ' ' + viewport.name);
		seenPaths.add(match.path);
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
	if (!input.targets.length) fail('Missing landed targets for screenshot proof');
	const states = resolveStates(input);
	if (typeof deps.renderState !== 'function' && typeof deps.renderStates !== 'function')
		fail('Missing live render callback for UI state capture');
	const { root, outDir, codeSha256, planSha256, planCommit, now } = input;
	const buildId = uiScreenshotBuildId({ planCommit, planSha256, codeSha256 });
	const projectId = uiScreenshotProjectId(root, input.projectId);
	const notBefore = input.notBefore ?? new Date();
	const entries = planStateEntries(input.plan);
	const seenPaths = new Set<string>();
	const ctx: VerifyCtx = { outDir, codeSha256, planSha256, buildId, projectId, now, notBefore };
	const failures: Array<{ error: unknown; message: string }> = [];
	const skippedStates: UiSkippedStateRecord[] = [];
	const reusedStates: UiReusedStateRecord[] = [];
	const reusedStateKeys = new Set<string>();
	const applicableByTarget = new Map<string, string[]>();
	const toRenderByTarget = new Map<string, string[]>();
	for (const target of input.targets) {
		const targetStates: string[] = [];
		const renderStatesList: string[] = [];
		for (const state of states) {
			if (isChildNotRenderedInState(target, entries.get(state))) {
				skippedStates.push({
					targetId: target.part,
					target: target.path,
					state,
					reason: 'not rendered in this state'
				});
				continue;
			}
			targetStates.push(state);
			if (input.reuseVerifiedPopulated && state === 'populated') {
				const key = `${target.part}:${state}`;
				try {
					const existing = verifyUiScreenshotProofs({
						outDir,
						expected: [
							{
								targetId: target.part,
								target: target.path,
								codeSha256,
								planSha256,
								buildId,
								projectId,
								states: [state]
							}
						],
						now,
						notBefore,
						reusedStateKeys: new Set([key])
					});
					const mine = existing.filter(
						(r) => r.targetId === target.part && r.target === target.path && r.state === state
					);
					if (UI_SCREENSHOT_VIEWPORTS.every((vp) => mine.some((r) => r.viewport === vp.name))) {
						for (const rec of mine) seenPaths.add(rec.path);
						reusedStateKeys.add(key);
						reusedStates.push({
							targetId: target.part,
							target: target.path,
							state,
							reason: 'reused verified capture from test-part-and-eye-review'
						});
						continue;
					}
				} catch {
					/* no valid reusable capture; render normally */
				}
			}
			renderStatesList.push(state);
		}
		applicableByTarget.set(target.part, targetStates);
		toRenderByTarget.set(target.part, renderStatesList);
	}
	if (typeof deps.renderStates === 'function') {
		const renderBatch = deps.renderStates;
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
						root,
						outDir,
						target,
						states: batch,
						codeSha256,
						planSha256,
						planCommit,
						projectId,
						buildId,
						viewports: UI_SCREENSHOT_VIEWPORTS,
						inputs: input.testerInputs
					});
					for (const state of targetStates) {
						verifyStateCapture(ctx, target, state, seenPaths);
					}
				} catch (error) {
					const msg = error instanceof Error ? error.message : String(error);
					failures.push({ error, message: `[${target.part}] ${msg}` });
				}
			})
		);
	} else {
		const renderSingle = deps.renderState!;
		for (const target of input.targets) {
			const targetStates = toRenderByTarget.get(target.part) ?? [];
			for (const state of targetStates) {
				const visualFixture = buildStateFixture(input, target, state, entries);
				try {
					await renderSingle({
						root,
						outDir,
						target,
						state,
						visualFixture,
						codeSha256,
						planSha256,
						planCommit,
						projectId,
						buildId,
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
	if (failures.length === 1) throw failures[0].error;
	if (failures.length > 1) {
		const firstCode =
			failures[0].error instanceof Error && typeof (failures[0].error as { code?: unknown }).code === 'string'
				? (failures[0].error as { code: string }).code
				: 'TEST_FACTORY_FAILED';
		throw Object.assign(new Error(failures.map((f) => f.message).join(' ; ')), { code: firstCode });
	}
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
	// Requirement: a state with a non-empty reach click sequence must render visibly different pixels from populated.
	for (const target of input.targets) {
		const popEntries = published.entries.filter(
			(r) => r.targetId === target.part && r.target === target.path && r.state === 'populated'
		);
		if (popEntries.length !== UI_SCREENSHOT_VIEWPORTS.length) continue;
		const popByVp = new Map(popEntries.map((r) => [r.viewport, r.sha256]));
		for (const state of applicableByTarget.get(target.part) ?? []) {
			if (state === 'populated') continue;
			const entry = entries.get(state);
			if (!resolveReachForTarget(input.plan, target, state, entry)) continue;
			const reach = entry && isRecord(entry['reach']) ? entry['reach'] : undefined;
			const clicks = reach
				? Array.isArray(reach['clicks'])
					? reach['clicks']
					: Array.isArray(reach['steps'])
						? reach['steps']
						: []
				: [];
			if (!clicks.length) continue;
			const stateEntries = published.entries.filter(
				(r) => r.targetId === target.part && r.target === target.path && r.state === state
			);
			const identical =
				stateEntries.length === UI_SCREENSHOT_VIEWPORTS.length &&
				stateEntries.every((r) => popByVp.get(r.viewport) === r.sha256);
			if (identical) {
				fail(
					`State "${state}" for ${target.part} has a reach sequence but rendered identical screenshots to "populated"`
				);
			}
		}
	}
	return {
		...published,
		...(skippedStates.length ? { skippedStates } : {}),
		...(reusedStates.length ? { reusedStates } : {})
	};
}
