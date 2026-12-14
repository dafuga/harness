// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync } from 'node:fs';
import { render, renderBatch } from './factoryRunUiBrowser';
import { loadApprovedDesignSpecs } from './factoryRunUiDesignSpecs';
import { matchFilterRuleForState } from './factoryRunUiFilterSweep';
import type { UiFilterRule } from './uiWiringFilterRules.types';
import { uiPartMount } from './factoryRunUiFixtureMount';
import { saveFailedUiPartShots, saveUiPart } from './factoryRunUiPartCapture';
import {
	isUiPartTesterHost,
	localUiPartTesterHost,
	uiPartTesterHostRefusalReason
} from './factoryRunUiPartHost';
import {
	runUiPartOverTransport,
	uiPartTransportInputFromBag,
	type BoundUiPartTesterDeps
} from './factoryRunUiPartLocalRunner';
import { compileUiPartComponents, documentHtml, parseUiPartCandidate } from './factoryRunUiPartTesterBundle';
import {
	classifyTransportError,
	normalizeDirectError,
	requireUiPartTesterProof,
	stageError,
	transportErrorDetail,
	type UiPartFailureStage
} from './factoryRunUiPartTesterErrors';
import { addReusedPlanModules } from './factoryRunUiReusedModules';
import { forgetUiRuntime, uiRuntime } from './factoryRunUiRuntime';
import { UI_SCREENSHOT_HOST, uiScreenshotBuildId, uiScreenshotProjectId } from './factoryRunUiScreenshotProof';
import { assertUiTargetApis } from './factoryRunUiTargetApis';
import { assertUiTargetFields } from './factoryRunUiTargetFields';
import { hubStyles } from './factoryUiHubCss';
import { resolveLockedBundleSeeds, type AcceptedCatalogSeed } from './uiWiringBundleMerge';
import type { UiPartLockedFile } from './factoryRunUiPartTransport.types';

export type { UiPartFailureStage } from './factoryRunUiPartTesterErrors';

let partTesterProof: symbol | undefined;
function getPartTesterProof(): symbol {
	return (partTesterProof ??= Symbol('UI part tester invocation'));
}

export function bindUiPartTester(req: Record<string, unknown>, inputs: Record<string, unknown>) {
	return { ...req, [getPartTesterProof()]: { inputs } };
}

/** Consume bag-bound tester inputs once per part; render direct on render host or ship via transport. */
export async function runBoundUiPartTesterWithDeps(
	root: string,
	request: Record<string, unknown>,
	outDir: string | undefined,
	deps: BoundUiPartTesterDeps
): Promise<Record<string, unknown>> {
	const proof = (request as Record<symbol, unknown>)[getPartTesterProof()] as
		| { inputs: Record<string, unknown> }
		| undefined;
	if (!proof) {
		throw Object.assign(new Error('E_ACTION_NOT_WIRED: part-tester:run has no live adapter'), {
			code: 'E_ACTION_NOT_WIRED'
		});
	}
	if ((deps.isTesterHost ?? isUiPartTesterHost)()) {
		return (deps.direct ?? runUiPartTester)(
			root,
			{ ...proof.inputs, part: request.part, target: request.target },
			outDir
		);
	}
	try {
		return await runUiPartOverTransport(uiPartTransportInputFromBag(proof.inputs, request, root), {
			outDir: outDir ?? root,
			localRepoRoot: root,
			runner: deps.runner,
			remoteRepoDir: deps.remoteRepoDir ?? process.env.HARNESS_UI_TEST_REPO,
			commandCommit: deps.commandCommit ?? (deps.env ?? process.env).HARNESS_UI_COMMAND_COMMIT,
			env: deps.env
		});
	} catch (error) {
		if (error instanceof Error && (error as { code?: string }).code === 'HOST_UNREACHABLE') {
			throw error;
		}
		throw stageError(classifyTransportError(error), true, transportErrorDetail(error));
	}
}

export function runBoundUiPartTester(
	root: string,
	request: Record<string, unknown>,
	outDir?: string
) {
	return runBoundUiPartTesterWithDeps(root, request, outDir, {});
}

function lockedSeedsFromRequest(
	root: string,
	request: Record<string, unknown>
): Map<string, AcceptedCatalogSeed> {
	const raw = request.lockedFiles as UiPartLockedFile[] | undefined;
	if (Array.isArray(raw) && raw.length > 0) {
		const map = new Map<string, AcceptedCatalogSeed>();
		for (const entry of raw) {
			requireUiPartTesterProof(
				entry &&
					typeof entry.path === 'string' &&
					typeof entry.content === 'string' &&
					typeof entry.sha256 === 'string' &&
					createHash('sha256').update(entry.content).digest('hex') === entry.sha256,
				'bundle',
				`file="${String(entry?.path ?? '')}": invalid or tampered lockedFiles transport entry`
			);
			map.set(entry.path, {
				content: entry.content,
				sourceBuild: 'transport-locked',
				sha256: entry.sha256,
				locked: true,
				props: []
			});
		}
		return map;
	}
	return resolveLockedBundleSeeds(root, request);
}

/** Render the exact generated target in an isolated browser before eye review. */
export async function runUiPartTester(
	root: string,
	request: Record<string, unknown>,
	outDir?: string
): Promise<Record<string, unknown>> {
	let stage: UiPartFailureStage = 'input';
	try {
		const input = parseUiPartCandidate(request);
		const lockedSeeds = lockedSeedsFromRequest(root, request);
		const allowedPaths = new Set([...input.prepared.map((r) => r.path), ...lockedSeeds.keys()]);
		stage = 'proof';
		const facts = assertUiTargetApis(root, request.planCommit, input.prepared, request['ui-part-code'], allowedPaths);
		assertUiTargetFields(facts, request['ui-part-code']);
		stage = 'bundle';
		const modules = compileUiPartComponents(root, input, lockedSeeds);
		addReusedPlanModules(root, request.planCommit, modules);
		stage = 'host';
		requireUiPartTesterProof(isUiPartTesterHost(), 'host', uiPartTesterHostRefusalReason());
		stage = 'input';
		requireUiPartTesterProof(outDir, 'input');
		mkdirSync(outDir, { recursive: true });
		requireUiPartTesterProof(lstatSync(outDir).isDirectory(), 'input');
		const selected = input.files.find((f) => f.path === input.proof.target);
		requireUiPartTesterProof(selected, 'bundle', `file="${input.proof.target}": target missing from bundle files`);
		stage = 'render';
		const styles = hubStyles(root, request, input.proof);
		const resolvedFields = facts.find((f) => f.path === input.proof.target)?.props;
		const imports = await uiRuntime(outDir, modules);
		modules.set('/', documentHtml(imports, styles));
		const designSpecs = loadApprovedDesignSpecs(root, request.planCommit, input.proof.part, request.planPath);
		const filterRules = Array.isArray(request.filterRules) ? (request.filterRules as UiFilterRule[]) : [];
		const buildId = uiScreenshotBuildId({ planCommit: request.planCommit, ...input.proof });
		const projectId = uiScreenshotProjectId(root, request.projectId);
		const rawBatch =
			Array.isArray(request.stateBatch) && request.stateBatch.length
				? (request.stateBatch as Array<{ state: string; visualFixture: Record<string, unknown> }>)
				: undefined;
		if (rawBatch) {
			const stateMounts = [];
			for (const entry of rawBatch) {
				const st = typeof entry.state === 'string' && entry.state.trim() ? entry.state.trim() : 'default';
				const mounted = await uiPartMount(
					{ ...request, state: st, visualFixture: entry.visualFixture },
					input.proof.target,
					selected.content,
					!!styles?.slot,
					resolvedFields
				);
				const filterRule = matchFilterRuleForState(
					filterRules,
					'reach' in mounted ? mounted.reach : undefined,
					'mount' in mounted ? mounted.mount?.props : undefined
				);
				stateMounts.push({
					state: st,
					mounted: {
						...mounted,
						...(filterRule ? { filterRule } : {}),
						...(filterRules.length ? { filterRules } : {})
					}
				});
			}
			const batchShots = await renderBatch(root, modules, input.proof.part, stateMounts, designSpecs);
			stage = 'proof';
			const screenshots = batchShots.flatMap(({ state: st, shots }) =>
				saveUiPart(outDir, shots, {
					...input.proof,
					state: st,
					buildId,
					projectId,
					capturedAt: new Date().toISOString(),
					capturedHost: localUiPartTesterHost() || UI_SCREENSHOT_HOST
				})
			);
			return { ok: true, passed: true, ...input.proof, screenshots };
		}
		const state = typeof request.state === 'string' && request.state.trim() ? request.state.trim() : 'default';
		const mounted = await uiPartMount(request, input.proof.target, selected.content, !!styles?.slot, resolvedFields);
		const filterRule = matchFilterRuleForState(
			filterRules,
			'reach' in mounted ? mounted.reach : undefined,
			'mount' in mounted ? mounted.mount?.props : undefined
		);
		modules.set('/mount.js', mounted.entry);
		const shots = await render(
			root,
			modules,
			input.proof.part,
			{
				...mounted,
				...(filterRule ? { filterRule } : {}),
				...(filterRules.length ? { filterRules } : {})
			},
			state,
			designSpecs
		);
		stage = 'proof';
		const screenshots = saveUiPart(outDir, shots, {
			...input.proof,
			state,
			buildId,
			projectId,
			capturedAt: new Date().toISOString(),
			capturedHost: localUiPartTesterHost() || UI_SCREENSHOT_HOST
		});
		return { ok: true, passed: true, ...input.proof, screenshots };
	} catch (error) {
		const failedShots =
			error && typeof error === 'object'
				? (error as { failedShots?: Array<{ width: number; height: number; bytes: Buffer; sha256: string }> })
						.failedShots
				: undefined;
		const failedState =
			error && typeof error === 'object' && typeof (error as { failedState?: unknown }).failedState === 'string'
				? (error as { failedState: string }).failedState
				: undefined;
		const state =
			failedState ??
			(typeof request.state === 'string' && request.state.trim() ? request.state.trim() : 'default');
		if (outDir && failedShots?.length) {
			try {
				const partName = typeof request.part === 'string' && request.part.trim() ? request.part : 'part';
				saveFailedUiPartShots(outDir, failedShots, partName, state);
			} catch {
				/* best-effort diagnostic screenshot persistence */
			}
		}
		forgetUiRuntime(outDir);
		throw normalizeDirectError(error, stage, state === 'default' ? undefined : state);
	}
}
