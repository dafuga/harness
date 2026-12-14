import { createHash } from 'node:crypto';
import {
	copyFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { assertNoSecretFilesInDir } from './factoryRunRemoteBuildHostSafety';
import { extractRemotePlanPin } from './factoryRunRemotePlanSync';
import { isChatSharedBuildingBlock } from '../../../configs/agents-providers/chatSharedPartsConfig';
import { readPlanShaForBaseDir } from './uiWiringResumeBase';
import { approvedCatalogComponents } from './uiWiringComposition';

/**
 * Single authoritative registry of every non-Git path that build-approved-ui-page reads
 * outside the checked-out repository, mapped to its remote env override so repo/ stays clean.
 */
export const NON_GIT_BUILD_INPUT_SPEC = [
	{
		id: 'reusable-parts',
		localDefaultRel: 'output/ember/opus/pins',
		envVar: 'HARNESS_REUSABLE_PARTS_DIR',
		stageRel: 'reusable-parts',
		requiredForUiBuild: true
	},
	{
		id: 'accepted-list',
		localDefaultRel: 'output/ember/opus/accepted/v13.txt',
		envVar: 'HARNESS_ACCEPTED_LIST_PATH',
		stageRel: 'accepted/v13.txt',
		requiredForUiBuild: false
	},
	{
		id: 'accepted-builds',
		localDefaultRel: 'output/ember/opus/builds',
		envVar: 'HARNESS_ACCEPTED_BUILDS_DIR',
		stageRel: 'accepted/builds',
		requiredForUiBuild: false
	},
	{
		id: 'reference-show',
		localDefaultRel: 'output/show',
		envVar: 'HARNESS_SHOW_DIR',
		stageRel: 'show',
		requiredForUiBuild: false
	}
] as const;

export interface StagedManifestFile {
	path: string;
	sha256: string;
	bytes: number;
}

export interface StagedRemoteBuildInputs {
	localStage: string;
	hasInputs: boolean;
	findingsBase?: string;
	hasBaseDir: boolean;
	stagedBaseRel?: string;
	hasPriorResume: boolean;
	hasReusableParts: boolean;
	hasAcceptedList: boolean;
	hasAcceptedBuilds: boolean;
	hasShowDir: boolean;
	manifestFiles: StagedManifestFile[];
}

function missingInput(name: string, pathDesc: string): never {
	throw Object.assign(
		new Error(`E_REQUIRED_INPUT_MISSING: missing non-git build input "${name}" (${pathDesc})`),
		{ code: 'E_REQUIRED_INPUT_MISSING', missingInput: name, missingPath: pathDesc }
	);
}

function findBaseReceiptAnchor(resolvedBase: string): { anchorDir: string; relBase: string } | undefined {
	let cur = resolve(resolvedBase);
	for (let depth = 0; depth < 4; depth += 1) {
		if (existsSync(join(cur, 'run-receipt.json')) || existsSync(join(cur, 'resume-state.json'))) {
			return { anchorDir: cur, relBase: relative(cur, resolve(resolvedBase)).split(sep).join('/') };
		}
		const parent = dirname(cur);
		if (parent === cur) break;
		cur = parent;
	}
	return undefined;
}

function resolveLocalBaseDir(baseDir: string, outDir: string, cwd: string): string {
	if (isAbsolute(baseDir) && existsSync(baseDir)) return baseDir;
	const underOut = resolve(outDir, baseDir);
	if (existsSync(underOut)) return underOut;
	const underCwd = resolve(cwd, baseDir);
	if (existsSync(underCwd)) return underCwd;
	missingInput('--base', baseDir);
}

function hashStagedTree(rootDir: string): StagedManifestFile[] {
	const entries: StagedManifestFile[] = [];
	const walk = (dir: string) => {
		for (const item of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
			a.name.localeCompare(b.name)
		)) {
			const abs = join(dir, item.name);
			if (item.isDirectory()) {
				walk(abs);
			} else if (item.isFile() && item.name !== 'stage-manifest.json') {
				const buf = readFileSync(abs);
				entries.push({
					path: relative(rootDir, abs).split(sep).join('/'),
					sha256: createHash('sha256').update(buf).digest('hex'),
					bytes: buf.byteLength
				});
			}
		}
	};
	walk(rootDir);
	return entries;
}

function stageReusablePartsPins(
	cwd: string,
	localStage: string,
	factoryName: string,
	env: Record<string, string | undefined>
): boolean {
	const pinsDir = env['HARNESS_REUSABLE_PARTS_DIR']?.trim() || join(cwd, 'output/ember/opus/pins');
	const isUiBuild = factoryName === 'UIBuildFactory';
	if (!existsSync(pinsDir)) {
		if (isUiBuild) missingInput('reusable-parts', pinsDir);
		return false;
	}
	const files = readdirSync(pinsDir).filter((f) => f.endsWith('.input.json') || f === 'index.json');
	if (!files.some((f) => f.endsWith('.input.json'))) {
		if (isUiBuild) missingInput('reusable-parts', `${pinsDir}/*.input.json (0 files)`);
		return false;
	}
	const destDir = join(localStage, 'reusable-parts');
	mkdirSync(destDir, { recursive: true });
	for (const file of files) copyFileSync(join(pinsDir, file), join(destDir, file));
	return true;
}

function requiredLockedCatalogParts(inputs?: Record<string, unknown>): string[] {
	const approved = inputs?.approvedPlan as { uiWiring?: { target?: string; bindings?: Array<{ component?: string; kind?: string }> } } | undefined;
	const wiring = approved?.uiWiring ?? (inputs?.uiWiring as { target?: string; bindings?: Array<{ component?: string; kind?: string }> } | undefined);
	if (!wiring?.target || !Array.isArray(wiring.bindings)) return [];
	const catalog = approvedCatalogComponents(wiring.target, wiring.bindings);
	if (!catalog.length) return [];
	const boundPaths = new Set(wiring.bindings.filter((b) => b.kind !== 'route' && b.component).map((b) => b.component!));
	return catalog
		.filter((c) => isChatSharedBuildingBlock(c.name) && boundPaths.has(c.component) && c.name !== wiring.target)
		.map((c) => c.name);
}

function stageAcceptedCatalogue(
	cwd: string,
	localStage: string,
	env: Record<string, string | undefined>,
	requiredLockedParts: readonly string[] = []
): { hasAcceptedList: boolean; hasAcceptedBuilds: boolean } {
	const listPath =
		env['HARNESS_ACCEPTED_LIST_PATH']?.trim() || join(cwd, 'output/ember/opus/accepted/v13.txt');
	if (!existsSync(listPath)) {
		if (requiredLockedParts.length > 0) {
			throw Object.assign(
				new Error(
					`E_MISSING_LOCKED_CATALOG: Plan requires locked building block(s) [${requiredLockedParts.join(', ')}] but accepted list v13.txt is missing`
				),
				{ code: 'E_MISSING_LOCKED_CATALOG' }
			);
		}
		return { hasAcceptedList: false, hasAcceptedBuilds: false };
	}
	const acceptedDir = join(localStage, 'accepted');
	mkdirSync(acceptedDir, { recursive: true });
	copyFileSync(listPath, join(acceptedDir, 'v13.txt'));
	const buildsRoot =
		env['HARNESS_ACCEPTED_BUILDS_DIR']?.trim() || join(cwd, 'output/ember/opus/builds');
	let copiedAnyReceipt = false;
	const copiedParts = new Set<string>();
	const lines = readFileSync(listPath, 'utf8')
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);
	for (const line of lines) {
		const parts = line.split(/\s+/);
		if (parts.length < 2) continue;
		const relBuild = parts[1];
		if (relBuild.includes('..') || isAbsolute(relBuild)) continue;
		const receiptSrc = join(buildsRoot, relBuild, 'run-receipt.json');
		if (!existsSync(receiptSrc)) continue;
		const receiptDest = join(acceptedDir, 'builds', relBuild, 'run-receipt.json');
		mkdirSync(dirname(receiptDest), { recursive: true });
		copyFileSync(receiptSrc, receiptDest);
		copiedAnyReceipt = true;
		copiedParts.add(parts[0]);
	}
	for (const reqPart of requiredLockedParts) {
		if (!copiedParts.has(reqPart)) {
			throw Object.assign(
				new Error(
					`E_MISSING_LOCKED_CATALOG: Plan requires locked building block "${reqPart}" but its accepted receipt is missing from v13.txt/builds`
				),
				{ code: 'E_MISSING_LOCKED_CATALOG' }
			);
		}
	}
	return { hasAcceptedList: true, hasAcceptedBuilds: copiedAnyReceipt };
}

function stageReferenceShowImages(
	cwd: string,
	localStage: string,
	partName: string | undefined,
	env: Record<string, string | undefined>
): boolean {
	if (!partName?.trim()) return false;
	const showRoot = env['HARNESS_SHOW_DIR']?.trim() || join(cwd, 'output/show');
	if (!existsSync(showRoot)) return false;
	let copied = false;
	for (const stamp of readdirSync(showRoot).filter((d) => /^\d{6}$/.test(d))) {
		const partDir = join(showRoot, stamp, partName.trim());
		const srcTxt = join(partDir, 'source.txt');
		if (!existsSync(srcTxt)) continue;
		if (!/Status:\s*FULL RECEIPT PASSED/i.test(readFileSync(srcTxt, 'utf8'))) continue;
		const destDir = join(localStage, 'show', stamp, partName.trim());
		mkdirSync(dirname(destDir), { recursive: true });
		cpSync(partDir, destDir, { recursive: true });
		copied = true;
	}
	return copied;
}

/**
 * Stage all non-Git files required by a remote build into a fresh temp folder,
 * verify required inputs exist and contain no secrets, and write stage-manifest.json.
 */
export function stageNonGitBuildInputs(options: {
	factoryName: string;
	cwd: string;
	outDir: string;
	inputs?: Record<string, unknown>;
	findingsFile?: string;
	baseDir?: string;
	resume?: boolean;
	env?: Record<string, string | undefined>;
}): StagedRemoteBuildInputs {
	const env = options.env ?? process.env;
	const localStage = mkdtempSync(join(tmpdir(), 'harness-remote-build-stage-'));
	let hasInputs = false;
	if (options.inputs && Object.keys(options.inputs).length > 0) {
		writeFileSync(join(localStage, 'inputs.json'), JSON.stringify(options.inputs, null, 2) + '\n', {
			mode: 0o600
		});
		hasInputs = true;
	}
	let findingsBase: string | undefined;
	if (options.findingsFile) {
		if (!existsSync(options.findingsFile)) missingInput('--findings-file', options.findingsFile);
		findingsBase = basename(options.findingsFile);
		copyFileSync(options.findingsFile, join(localStage, findingsBase));
	}
	let hasBaseDir = false;
	let stagedBaseRel: string | undefined;
	if (options.baseDir) {
		const resolvedBase = resolveLocalBaseDir(options.baseDir, options.outDir, options.cwd);
		const anchor = findBaseReceiptAnchor(resolvedBase);
		if (anchor) {
			const rel = anchor.relBase && anchor.relBase !== '.' ? anchor.relBase : '';
			const destBase = rel ? join(localStage, 'base', rel) : join(localStage, 'base');
			mkdirSync(dirname(destBase), { recursive: true });
			cpSync(resolvedBase, destBase, { recursive: true });
			if (rel) {
				mkdirSync(join(localStage, 'base'), { recursive: true });
				for (const f of ['run-receipt.json', 'resume-state.json']) {
					const src = join(anchor.anchorDir, f);
					if (existsSync(src)) copyFileSync(src, join(localStage, 'base', f));
				}
			}
			stagedBaseRel = rel ? `base/${rel}` : 'base';
		} else {
			mkdirSync(join(localStage, 'base'), { recursive: true });
			cpSync(resolvedBase, join(localStage, 'base', 'attempt'), { recursive: true });
			stagedBaseRel = 'base/attempt';
		}
		hasBaseDir = true;
		const pin = extractRemotePlanPin(options.inputs);
		const basePlanSha = readPlanShaForBaseDir(resolvedBase);
		if (pin?.planSha256 && basePlanSha && basePlanSha !== pin.planSha256) {
			throw Object.assign(
				new Error(
					`E_BASE_PLAN_SHA_MISMATCH: --base receipt planSha256=${basePlanSha} != pin planSha256=${pin.planSha256}`
				),
				{ code: 'E_BASE_PLAN_SHA_MISMATCH' }
			);
		}
	}
	let hasPriorResume = false;
	if (options.resume) {
		const priorDir = join(localStage, 'prior');
		for (const file of ['resume-state.json', 'run-receipt.json']) {
			const src = join(options.outDir, file);
			if (!existsSync(src)) continue;
			mkdirSync(priorDir, { recursive: true });
			copyFileSync(src, join(priorDir, file));
			if (file === 'resume-state.json' || file === 'run-receipt.json') hasPriorResume = true;
		}
		if (!hasPriorResume) {
			missingInput('--resume prior state', `${options.outDir}/{resume-state.json,run-receipt.json}`);
		}
	}
	const hasReusableParts = stageReusablePartsPins(options.cwd, localStage, options.factoryName, env);
	const { hasAcceptedList, hasAcceptedBuilds } = stageAcceptedCatalogue(
		options.cwd,
		localStage,
		env,
		requiredLockedCatalogParts(options.inputs)
	);
	const partName =
		typeof options.inputs?.page === 'string'
			? options.inputs.page
			: typeof options.inputs?.part === 'string'
				? options.inputs.part
				: undefined;
	const hasShowDir = stageReferenceShowImages(options.cwd, localStage, partName, env);

	assertNoSecretFilesInDir(localStage);
	const manifestFiles = hashStagedTree(localStage);
	writeFileSync(
		join(localStage, 'stage-manifest.json'),
		JSON.stringify({ version: 1, files: manifestFiles }, null, 2) + '\n',
		{ mode: 0o600 }
	);
	return {
		localStage,
		hasInputs,
		findingsBase,
		hasBaseDir,
		stagedBaseRel,
		hasPriorResume,
		hasReusableParts,
		hasAcceptedList,
		hasAcceptedBuilds,
		hasShowDir,
		manifestFiles
	};
}

/** Build shell export lines pointing the remote process at staged non-git inputs (never touching repo/). */
export function buildStagedInputEnvExports(
	remoteRunDir: string,
	staged: Pick<
		StagedRemoteBuildInputs,
		'hasReusableParts' | 'hasAcceptedList' | 'hasAcceptedBuilds' | 'hasShowDir'
	>
): string[] {
	const lines: string[] = [];
	if (staged.hasReusableParts) {
		lines.push(`export HARNESS_REUSABLE_PARTS_DIR="$HOME/${remoteRunDir}/in/reusable-parts"`);
	}
	if (staged.hasAcceptedList) {
		lines.push(`export HARNESS_ACCEPTED_LIST_PATH="$HOME/${remoteRunDir}/in/accepted/v13.txt"`);
	}
	if (staged.hasAcceptedBuilds) {
		lines.push(`export HARNESS_ACCEPTED_BUILDS_DIR="$HOME/${remoteRunDir}/in/accepted/builds"`);
	}
	if (staged.hasShowDir) {
		lines.push(`export HARNESS_SHOW_DIR="$HOME/${remoteRunDir}/in/show"`);
	}
	return lines;
}
