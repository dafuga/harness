import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { compile } from 'svelte/compiler';
import ts from 'typescript';
import { verifyUi } from './uiWiringSource';
import { resolveAcceptedCatalogFiles } from './uiWiringBundleMerge';
import { resolveLockedChildSources } from './uiWiringSafeComponentHref';
import { uiColorTokenIssues } from './uiColorTokenCheck';
import { uiModuleCheckIssues } from './moduleUnitTestUiCheck';
import { uiLocalToggleAndFontIssues } from './uiWiringLocalToggleFont';
import { resolveBuildFileContract } from './uiWiringBuildFiles';
import { checkPlanReusesExistingParts } from './uiWiringReusableParts';
import { createUiTypeResolver, uiProps } from './factoryUiProps';
import { siblingPath, typeResolver } from './factoryRunUiTargetApiGit';
import { uiPartMount } from './factoryRunUiFixtureMount';
import { buildSignedVisualFixture } from './factoryRunUiVisualFixture';
import { validateUiBuildRequestShape } from './factoryRunUiTargets';
import { privacyIssuesInPlan } from './uiWiringPrivacyCheck';
import { collectCountParityIssues, collectWiringConsistencyIssues } from './uiWiringCountParity';
import type { PinPreflightParams, PinPreflightResult, PlanShape } from './uiWiringPinPreflight.types';
import { synthesizeCanonicalSvelteBundle } from './uiWiringPinPreflightSynth';
import { checkDemandedFixtureProps, checkMinimalSamplePreflight } from './uiWiringPinPreflightChecks';

export type { PinPreflightResult } from './uiWiringPinPreflight.types';
export { synthesizeCanonicalSvelteBundle } from './uiWiringPinPreflightSynth';

function loadPreflightPlan(params: PinPreflightParams): PlanShape | undefined {
	if (params.approvedPlan) {
		const raw = (params.approvedPlan as { uiWiring?: PlanShape }).uiWiring;
		if (raw) return raw;
	}
	if (params.planPath && existsSync(params.planPath)) {
		return (JSON.parse(readFileSync(params.planPath, 'utf8')) as { uiWiring?: PlanShape }).uiWiring;
	}
	return undefined;
}

function readExistingComponentSource(cp: string, catalogRoot: string, params: PinPreflightParams): string | undefined {
	if (params.planCommit && existsSync(catalogRoot)) {
		try {
			return execFileSync('git', ['-C', catalogRoot, 'show', `${params.planCommit}:${cp}`], {
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'ignore']
			});
		} catch {
			/* not committed at planCommit */
		}
	}
	if (existsSync(join(params.root, cp))) return readFileSync(join(params.root, cp), 'utf8');
	return undefined;
}

function registerReusedComponent(
	cp: string,
	catalogRoot: string,
	params: PinPreflightParams,
	reusedPaths: Set<string>,
	pinnedCatalogProps: Map<string, Set<string>>
): void {
	if (cp.includes('/pages/') || /Page\.svelte$/i.test(cp)) return;
	const existingSrc = readExistingComponentSource(cp, catalogRoot, params);
	if (!existingSrc) return;
	reusedPaths.add(cp);
	try {
		const res = createUiTypeResolver({
			roots: [catalogRoot, params.root].filter((r): r is string => Boolean(r)),
			fallback: params.planCommit ? typeResolver(params.root, params.planCommit) : undefined
		});
		pinnedCatalogProps.set(cp, new Set(uiProps(existingSrc, false, res, cp).map((f) => f.name)));
	} catch {
		/* ignore */
	}
}

function discoverReusedCatalog(plan: PlanShape, params: PinPreflightParams) {
	const catalogRoot = params.workDir && existsSync(params.workDir) ? params.workDir : params.root;
	const reusedPaths = new Set<string>(params.reusedPaths ?? []);
	const pinnedCatalogProps = new Map<string, Set<string>>();
	for (const [k, v] of params.pinnedCatalogProps ?? []) pinnedCatalogProps.set(k, new Set(v));
	const isPagePlan = plan.kind !== 'component' && plan.target !== 'HubPagesShell';
	if (!isPagePlan || params.reusedPaths) return { reusedPaths, pinnedCatalogProps };
	for (const cp of new Set(plan.bindings.map((b) => b.component))) {
		registerReusedComponent(cp, catalogRoot, params, reusedPaths, pinnedCatalogProps);
	}
	return { reusedPaths, pinnedCatalogProps };
}

function hasApprovedPlanEnvelope(rec: Record<string, unknown> | undefined): rec is Record<string, unknown> {
	return Boolean(rec && ('parts' in rec || 'schemaVersion' in rec || 'sections' in rec));
}

function resolvedPlanCommit(commit: string | undefined): string {
	return commit && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit) ? commit : '0'.repeat(40);
}

function validateApprovedPlanShape(plan: PlanShape, params: PinPreflightParams): string[] {
	const approvedRec = params.approvedPlan;
	if (!hasApprovedPlanEnvelope(approvedRec)) return [];
	const buildName = typeof approvedRec.name === 'string' ? approvedRec.name : params.page;
	const item = typeof approvedRec.item === 'string' && approvedRec.item.trim() ? approvedRec.item : 'preflight';
	const planCommit = resolvedPlanCommit(params.planCommit);
	const planPath = params.planPath ?? `output/build-plans/${buildName}/run-1/plan.json`;
	const target = approvedRec.kind === 'component' || plan.kind === 'component' ? 'component' : 'page';
	return validateUiBuildRequestShape({
		item,
		buildName,
		planPath,
		planSha256: params.planSha256 ?? '0'.repeat(64),
		planCommit,
		approvedPlan: approvedRec,
		targets: [target],
		plan: { item, name: buildName, branch: 'build/' + item, from: planCommit, target, parts: approvedRec.parts }
	});
}

async function verifyFileCompileAndMount(
	file: { path: string; content: string },
	plan: PlanShape,
	params: PinPreflightParams,
	planSha: string,
	issues: string[],
	resolveType?: ReturnType<typeof createUiTypeResolver>
): Promise<void> {
	const partName = basename(file.path, '.svelte');
	try {
		compile(file.content, { filename: file.path, modernAst: true, css: 'injected' });
	} catch (e) {
		issues.push(`Svelte compile failed (${file.path}): ${e instanceof Error ? e.message : String(e)}`);
	}
	try {
		uiProps(file.content, false, resolveType, file.path);
	} catch (e) {
		issues.push(`Prop contract failed (${file.path}): ${e instanceof Error ? e.message : String(e)}`);
	}
	for (const st of plan.states.filter((s) => !s.notApplicable)) {
		const fp = st.fixtureProps?.[file.path];
		if (!fp) continue;
		try {
			const signed = buildSignedVisualFixture({ part: partName, target: file.path, state: st.name, planSha256: planSha, props: fp, entry: st });
			await uiPartMount(
				{ part: partName, target: file.path, planSha256: planSha, state: st.name, visualFixture: signed, approvedPlan: params.approvedPlan ?? { uiWiring: plan } },
				file.path,
				file.content,
				false
			);
		} catch (e) {
			issues.push(`Mount failed (${file.path}, state=${st.name}): ${e instanceof Error ? e.message : String(e)}`);
		}
	}
}

function checkExistingTargetContracts(
	plan: PlanShape,
	params: PinPreflightParams,
	reusedPaths: ReadonlySet<string>
): string[] {
	const issues: string[] = [];
	const catalogRoot = params.workDir && existsSync(params.workDir) ? params.workDir : params.root;
	const commit = params.planCommit && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(params.planCommit) ? params.planCommit : undefined;
	const gitResolve = commit ? typeResolver(catalogRoot, commit) : undefined;
	const resolve = (specifier: string, fromPath: string): ts.SourceFile | undefined => {
		if (!specifier.startsWith('./') && !specifier.startsWith('../')) return undefined;
		if (gitResolve) {
			try {
				const fromGit = gitResolve(specifier, fromPath);
				if (fromGit) return fromGit;
			} catch {
				/* commit may live in pins worktree; fall back to disk */
			}
		}
		const rel = siblingPath(specifier, fromPath);
		if (!rel || !existsSync(join(catalogRoot, rel))) return undefined;
		return ts.createSourceFile(rel, readFileSync(join(catalogRoot, rel), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	};
	for (const cp of new Set(plan.bindings.map((b) => b.component))) {
		if (reusedPaths.has(cp)) continue;
		const isReplacedHub =
			/^packages\/(?:reports|hub)\/src\/built\/(?:pages|components)\/Hub[A-Z]\w*\.svelte$/.test(cp) &&
			plan.states.length > 0 &&
			plan.bindings.length > 0;
		if (isReplacedHub) continue;
		const existingSrc = readExistingComponentSource(cp, catalogRoot, params);
		if (!existingSrc) continue;
		try {
			uiProps(existingSrc, false, resolve, cp);
		} catch (e) {
			issues.push(`Existing target prop contract failed (${cp}): ${e instanceof Error ? e.message : String(e)}`);
		}
	}
	return issues;
}

export async function runPinPreflight(params: PinPreflightParams): Promise<PinPreflightResult> {
	const plan = loadPreflightPlan(params);
	if (!plan) return { page: params.page, ok: false, issues: ['Missing uiWiring plan'], files: [] };
	const { reusedPaths, pinnedCatalogProps } = discoverReusedCatalog(plan, params);
	const fileContract = resolveBuildFileContract({ plan, reusedPaths });
	const seededAccepted = resolveAcceptedCatalogFiles(
		params.root,
		plan as Parameters<typeof resolveAcceptedCatalogFiles>[1],
		reusedPaths
	);
	const lockedSourceMap = new Map(
		[...seededAccepted.entries()].filter(([, s]) => s.locked).map(([p, s]) => [p, s.content])
	);
	const rawBundle = synthesizeCanonicalSvelteBundle(plan, { reusedPaths });
	const mergedFiles = rawBundle.files.map((f) =>
		lockedSourceMap.has(f.path) ? { path: f.path, content: lockedSourceMap.get(f.path)! } : f
	);
	for (const [p, content] of lockedSourceMap) {
		if (!mergedFiles.some((f) => f.path === p)) mergedFiles.push({ path: p, content });
	}
	const bundle = { files: mergedFiles };
	const bundleJson = JSON.stringify(bundle);
	const syntheticPrepared = [...fileContract.partToPath.entries()].map(([part, path]) => ({ part, path }));
	const moduleIssues = await uiModuleCheckIssues(syntheticPrepared, bundleJson, fileContract.partToPath);
	const issues: string[] = [
		...validateApprovedPlanShape(plan, params),
		...checkExistingTargetContracts(plan, params, reusedPaths),
		...checkPlanReusesExistingParts(params.root, plan, reusedPaths, params.approvedPlan),
		...privacyIssuesInPlan(plan, { root: params.root }),
		...collectCountParityIssues(plan),
		...collectWiringConsistencyIssues(plan),
		...checkDemandedFixtureProps(plan),
		...checkMinimalSamplePreflight(plan, params, pinnedCatalogProps, reusedPaths, lockedSourceMap.size ? lockedSourceMap : undefined),
		...verifyUi(
			plan as Parameters<typeof verifyUi>[0],
			bundleJson,
			undefined,
			pinnedCatalogProps,
			reusedPaths,
			resolveLockedChildSources(
				reusedPaths,
				lockedSourceMap.size ? lockedSourceMap : undefined,
				[params.workDir, params.root].filter((r): r is string => Boolean(r))
			)
		),
		...moduleIssues,
		...uiColorTokenIssues(params.root, bundleJson, new Set(lockedSourceMap.keys())),
		...uiLocalToggleAndFontIssues(plan as Parameters<typeof uiLocalToggleAndFontIssues>[0], bundleJson, params.root)
	];
	const planSha = params.planSha256 ?? '0'.repeat(64);
	const bundleTypeResolver = createUiTypeResolver({
		files: new Map(bundle.files.map((f) => [f.path, f.content])),
		roots: [params.workDir, params.root].filter((r): r is string => Boolean(r)),
		fallback: params.planCommit ? typeResolver(params.root, params.planCommit) : undefined
	});
	for (const file of bundle.files) {
		if (!file.path.endsWith('.svelte')) continue;
		await verifyFileCompileAndMount(file, plan, params, planSha, issues, bundleTypeResolver);
	}
	const deduped = [...new Set(issues)];
	return { page: params.page, ok: deduped.length === 0, issues: deduped, files: bundle.files.map((f) => f.path) };
}
