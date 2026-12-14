import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { compile } from 'svelte/compiler';
import { verifyUi } from './uiWiringSource';
import { uiColorTokenIssues } from './uiColorTokenCheck';
import { uiProps } from './factoryUiProps';
import { uiPartMount } from './factoryRunUiFixtureMount';
import { buildSignedVisualFixture } from './factoryRunUiVisualFixture';
import { validateUiBuildRequestShape } from './factoryRunUiTargets';
import { privacyIssuesInPlan } from './uiWiringPrivacyCheck';
import type { PinPreflightParams, PinPreflightResult, PlanShape } from './uiWiringPinPreflight.types';
import { synthesizeCanonicalSvelteBundle } from './uiWiringPinPreflightSynth';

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
		pinnedCatalogProps.set(cp, new Set(uiProps(existingSrc, false, undefined, cp).map((f) => f.name)));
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
	issues: string[]
): Promise<void> {
	const partName = basename(file.path, '.svelte');
	try {
		compile(file.content, { filename: file.path, modernAst: true, css: 'injected' });
	} catch (e) {
		issues.push(`Svelte compile failed (${file.path}): ${e instanceof Error ? e.message : String(e)}`);
	}
	try {
		uiProps(file.content, false, undefined, file.path);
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

export async function runPinPreflight(params: PinPreflightParams): Promise<PinPreflightResult> {
	const plan = loadPreflightPlan(params);
	if (!plan) return { page: params.page, ok: false, issues: ['Missing uiWiring plan'], files: [] };
	const { reusedPaths, pinnedCatalogProps } = discoverReusedCatalog(plan, params);
	const bundle = synthesizeCanonicalSvelteBundle(plan, { reusedPaths });
	const bundleJson = JSON.stringify(bundle);
	const issues: string[] = [
		...validateApprovedPlanShape(plan, params),
		...privacyIssuesInPlan(plan, { root: params.root }),
		...verifyUi(plan as Parameters<typeof verifyUi>[0], bundleJson, undefined, pinnedCatalogProps, reusedPaths),
		...uiColorTokenIssues(params.root, bundleJson)
	];
	const planSha = params.planSha256 ?? '0'.repeat(64);
	for (const file of bundle.files) {
		await verifyFileCompileAndMount(file, plan, params, planSha, issues);
	}
	const deduped = [...new Set(issues)];
	return { page: params.page, ok: deduped.length === 0, issues: deduped, files: bundle.files.map((f) => f.path) };
}
