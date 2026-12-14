import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import sharp from 'sharp';
import {
	isUiPartTesterHost,
	resolveUiPartTransportHost
} from '../../../../src/commands/development-tooling/factory-command/factoryRunUiPartHost';
import { runUiPartOverTransport } from '../../../../src/commands/development-tooling/factory-command/factoryRunUiPartLocalRunner';
import { verifyUiPartProof } from '../../../../src/commands/development-tooling/factory-command/factoryRunUiPartTransport';
import type { UiPartTransportInput } from '../../../../src/commands/development-tooling/factory-command/factoryRunUiPartTransport.types';
import { buildSignedVisualFixture } from '../../../../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';
import {
	collectReceiptPathsUnder,
	parseVerifiedReceipt
} from '../../../../src/commands/development-tooling/factory-command/v7PreviewReceipt';

const REPO_ROOT = '/Users/danielfugere/projects/harness-hub-ember';
const BUILDS_DIR = join(REPO_ROOT, 'output/ember/opus/builds');
const DEPLOY_MD_PATH = join(REPO_ROOT, 'output/v9-trial/DEPLOY.md');
const ACCEPTED_FILES = [
	join(REPO_ROOT, 'output/ember/opus/accepted/v11.txt'),
	join(REPO_ROOT, 'output/ember/opus/accepted/v12.txt')
] as const;
const LOCAL_REPO_ROOT = '/private/tmp/hub-build-pins/work';
const REMOTE_REPO_DIR = process.env.HARNESS_UI_REMOTE_REPO_DIR || 'projects/harness-hub-ember';
const MAX_LOAD = 20;
const SIDECAR_DIR_NAME = 'proof-artifacts-topleft';
const dryRun = process.argv.includes('--dry-run');
const onlyComponents = process.argv.includes('--only-components');

function parseOnlyFilter(argv: string[]): Set<string> | undefined {
	const names: string[] = [];
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === '--only') {
			const next = argv[i + 1];
			if (!next || next.startsWith('--')) {
				console.error('STOP: --only requires a page/component name (e.g. --only Home)');
				process.exit(2);
			}
			names.push(...next.split(',').map((s) => s.trim()).filter(Boolean));
			i++;
		} else if (arg.startsWith('--only=')) {
			names.push(...arg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean));
		}
	}
	return names.length ? new Set(names) : undefined;
}
const onlyFilter = parseOnlyFilter(process.argv.slice(2));

if (!dryRun && !process.env.TRACKER_RUN_ID?.trim()) {
	console.error(
		'STOP: TRACKER_RUN_ID is required. Run this script only inside the managed tracker session (auto-yghv0t-r4127).'
	);
	process.exit(2);
}

type AcceptedEntry = {
	pageKey: string;
	runId: string;
	expectedHashPrefix: string;
	pageDir: string;
};

type PreparedTarget = {
	part: string;
	target: string;
	componentName: string;
	path: string;
	sharedDependencies: string[];
	planSha256: string;
	content: string;
};

type StateSpec = {
	name: string;
	notApplicable?: string;
	shows?: string;
	fixtureProps?: Record<string, Record<string, unknown>>;
	reach?: unknown;
};

type SidecarShot = {
	part: string;
	state: string;
	viewport: string;
	width: number;
	height: number;
	path: string;
	sha256: string;
	capturedHost: string;
};

type SidecarIndex = {
	pageKey: string;
	runId: string;
	bundleSha256: string;
	planCommit: string;
	planSha256: string;
	commandCommit: string;
	retakenAt: string;
	host: string;
	parts: Array<{
		part: string;
		target: string;
		propsSource?: 'sample props' | 'plan fixture';
		componentFraming?: 'natural' | 'viewport';
		transportRoute?: string;
		screenshots: SidecarShot[];
	}>;
};

function isStandaloneComponent(target: string, part: string): boolean {
	return target.includes('/components/') && part !== 'HubPagesShell';
}

/**
 * Complete made-up sample props for standalone explorer components whose plan fixtures are
 * incomplete or malformed. Accepted bundles and receipts are never modified; retaken parts
 * using these overrides are marked propsSource: "sample props" in index.json.
 */
function sampleComponentPropsForState(
	part: string,
	stateName: string,
	originalProps: Record<string, unknown>
): { props: Record<string, unknown>; usedSample: boolean } {
	if (part === 'AskAnswerForm') {
		if (stateName === 'empty') return { props: originalProps, usedSample: false };
		const isDirect = stateName === 'sentDirect';
		const options = isDirect
			? [
					{
						label: 'Tuesday 10:00',
						effect: 'Schedules the planning review on Tuesday morning',
						recommended: true
					},
					{
						label: 'Wednesday 14:00',
						effect: 'Moves the review to Wednesday afternoon'
					}
				]
			: [
					{
						label: 'Approve plan',
						effect: 'Approves the plan and continues the build',
						recommended: true
					},
					{
						label: 'Ask for changes',
						effect: 'Sends the plan back for revision'
					}
				];
		return {
			usedSample: true,
			props: {
				question:
					typeof originalProps.question === 'string' && originalProps.question.trim()
						? originalProps.question
						: 'Should we approve the release plan for the next build?',
				options,
				confirm: isDirect ? null : (originalProps.confirm ?? 'deploy')
			}
		};
	}
	if (part === 'VaultRequestCard') {
		if (stateName === 'empty') return { props: originalProps, usedSample: false };
		const req = originalProps.request;
		if (req && typeof req === 'object' && !Array.isArray(req)) {
			const rec = req as Record<string, unknown>;
			return {
				usedSample: true,
				props: {
					request: {
						...rec,
						status: stateName === 'history' ? 'approved' : (rec.status ?? 'pending'),
						safeOutcome: rec.safeOutcome ?? 'read-only'
					}
				}
			};
		}
	}
	return { props: originalProps, usedSample: false };
}

/** Frame a standalone component PNG to its painted content bounding box + airPx. */
async function cropComponentToNaturalSize(
	pngBytes: Buffer,
	airPx = 24
): Promise<{ buffer: Buffer; width: number; height: number }> {
	const { data, info } = await sharp(pngBytes)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const { width, height } = info;
	const sx = Math.min(4, width - 1);
	const sy = Math.min(4, height - 1);
	const base = (sy * width + sx) * 4;
	const [r0, g0, b0] = [data[base], data[base + 1], data[base + 2]];
	let minX = width;
	let minY = height;
	let maxX = 0;
	let maxY = 0;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = (y * width + x) * 4;
			if (Math.abs(data[i] - r0) + Math.abs(data[i + 1] - g0) + Math.abs(data[i + 2] - b0) > 14) {
				if (x < minX) minX = x;
				if (x > maxX) maxX = x;
				if (y < minY) minY = y;
				if (y > maxY) maxY = y;
			}
		}
	}
	if (maxX <= minX || maxY <= minY) {
		return { buffer: pngBytes, width, height };
	}
	const left = Math.max(0, minX - airPx);
	const top = Math.max(0, minY - airPx);
	const right = Math.min(width, maxX + 1 + airPx);
	const bottom = Math.min(height, maxY + 1 + airPx);
	const cropW = Math.min(width - left, Math.max(120, right - left));
	const cropH = Math.min(height - top, Math.max(64, bottom - top));
	const buffer = await sharp(pngBytes)
		.extract({ left, top, width: cropW, height: cropH })
		.png()
		.toBuffer();
	return { buffer, width: cropW, height: cropH };
}

const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

function readAcceptedEntries(): AcceptedEntry[] {
	const byPage = new Map<string, AcceptedEntry>();
	// 1. Baseline PASSED entries from DEPLOY.md (Tasks, Reminders, Settings, PageHeading, HubPagesShell, ...)
	if (existsSync(DEPLOY_MD_PATH)) {
		for (const line of readFileSync(DEPLOY_MD_PATH, 'utf8').split(/\r?\n/)) {
			if (!line.startsWith('|')) continue;
			const cols = line.split('|').map((c) => c.trim());
			if (cols.length < 8) continue;
			const pageKey = cols[1];
			const status = cols[3];
			const hashPrefix = cols[6].replace(/`/g, '').trim().toLowerCase();
			const receiptPath = cols[7];
			if (status !== 'PASSED' || !/^[a-f0-9]{7,64}$/.test(hashPrefix) || !receiptPath.endsWith('run-receipt.json')) {
				continue;
			}
			const m = /builds\/(\d{6})\//.exec(receiptPath);
			byPage.set(pageKey, {
				pageKey,
				runId: m?.[1] ?? 'baseline',
				expectedHashPrefix: hashPrefix,
				pageDir: dirname(receiptPath)
			});
		}
	}
	// 2. Overrides from accepted/v11.txt and accepted/v12.txt in order
	for (const file of ACCEPTED_FILES) {
		if (!existsSync(file)) throw new Error(`Missing accepted list: ${file}`);
		for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
			const line = raw.trim();
			if (!line || line.startsWith('#')) continue;
			const [pageKey, runId, hashPrefix] = line.split(/\s+/);
			if (!pageKey || !runId || !hashPrefix) {
				throw new Error(`Malformed accepted entry in ${file}: "${line}"`);
			}
			byPage.set(pageKey, {
				pageKey,
				runId,
				expectedHashPrefix: hashPrefix.toLowerCase(),
				pageDir: join(BUILDS_DIR, runId, pageKey)
			});
		}
	}
	if (onlyFilter) {
		const missing = [...onlyFilter].filter((name) => !byPage.has(name));
		if (missing.length) {
			throw new Error(`STOP: --only unknown accepted page(s): ${missing.join(', ')}`);
		}
		return [...byPage.values()].filter((e) => onlyFilter.has(e.pageKey));
	}
	return [...byPage.values()];
}

function walkFiles(dir: string): string[] {
	if (!existsSync(dir)) return [];
	const out: string[] = [];
	const stack = [dir];
	while (stack.length > 0) {
		const cur = stack.pop()!;
		for (const entry of readdirSync(cur, { withFileTypes: true })) {
			const full = join(cur, entry.name);
			if (entry.isDirectory()) stack.push(full);
			else if (entry.isFile()) out.push(full);
		}
	}
	return out.sort();
}

/** Snapshot SHA-256 of every receipt and every file under original proof-artifacts/. */
function snapshotProtectedFiles(pageDir: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const receiptPath of collectReceiptPathsUnder(pageDir)) {
		map.set(receiptPath, sha256(readFileSync(receiptPath)));
	}
	const proofDirs: string[] = [];
	const direct = join(pageDir, 'proof-artifacts');
	if (existsSync(direct)) proofDirs.push(direct);
	for (const entry of readdirSync(pageDir, { withFileTypes: true })) {
		if (entry.isDirectory() && entry.name.startsWith('resume-')) {
			const nested = join(pageDir, entry.name, 'proof-artifacts');
			if (existsSync(nested)) proofDirs.push(nested);
		}
	}
	for (const dir of proofDirs) {
		for (const file of walkFiles(dir)) {
			map.set(file, sha256(readFileSync(file)));
		}
	}
	return map;
}

function assertProtectedFilesUnchanged(pageDir: string, before: Map<string, string>) {
	const after = snapshotProtectedFiles(pageDir);
	if (before.size !== after.size) {
		throw new Error(`Protected file count changed under ${pageDir} (before=${before.size}, after=${after.size})`);
	}
	for (const [file, hash] of before) {
		const now = after.get(file);
		if (now !== hash) {
			throw new Error(`Protected file modified: ${file} (before=${hash.slice(0, 12)}, after=${now?.slice(0, 12)})`);
		}
	}
}

function checkLoadLimit(targetHost: string) {
	const localLoad = loadavg()[0] ?? 0;
	if (localLoad >= MAX_LOAD) {
		throw new Error(`STOP: local 1m load ${localLoad.toFixed(2)} >= ${MAX_LOAD}; resume later`);
	}
	if (dryRun) return;
	const res = spawnSync('tracker', ['machines', '--json'], { encoding: 'utf8', timeout: 5_000 });
	if (res.status === 0 && res.stdout) {
		try {
			const machines = JSON.parse(res.stdout) as Array<{ node?: string; load?: number[] }>;
			const remote = machines.find((m) => m.node === targetHost);
			const remoteLoad = remote?.load?.[0];
			if (typeof remoteLoad === 'number' && remoteLoad >= MAX_LOAD) {
				throw new Error(`STOP: ${targetHost} 1m load ${remoteLoad.toFixed(2)} >= ${MAX_LOAD}; resume later`);
			}
		} catch (err) {
			if (err instanceof Error && err.message.startsWith('STOP:')) throw err;
		}
	}
}

function findMatchingResumeBag(pageDir: string, codeSha256: string): Record<string, unknown> | undefined {
	const candidates: string[] = [];
	const stack = [pageDir];
	while (stack.length > 0) {
		const cur = stack.pop()!;
		const rs = join(cur, 'resume-state.json');
		if (existsSync(rs)) candidates.push(rs);
		for (const entry of readdirSync(cur, { withFileTypes: true })) {
			if (entry.isDirectory() && entry.name.startsWith('resume-')) {
				stack.push(join(cur, entry.name));
			}
		}
	}
	candidates.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
	for (const rsPath of candidates) {
		try {
			const parsed = JSON.parse(readFileSync(rsPath, 'utf8')) as { bag?: Record<string, unknown> };
			const bag = parsed.bag;
			if (!bag) continue;
			if (typeof bag['ui-part-code'] === 'string' && sha256(bag['ui-part-code']) === codeSha256) {
				return bag;
			}
		} catch {
			// continue
		}
	}
	// Fallback: any resume-state with prepared-targets + planCommit/planSha256
	for (const rsPath of candidates) {
		try {
			const parsed = JSON.parse(readFileSync(rsPath, 'utf8')) as { bag?: Record<string, unknown> };
			if (parsed.bag?.['prepared-targets'] && parsed.bag?.['planCommit']) return parsed.bag;
		} catch {
			// continue
		}
	}
	return undefined;
}

function loadExactAcceptedBundle(entry: AcceptedEntry) {
	if (!existsSync(entry.pageDir)) {
		throw new Error(`Missing accepted build directory: ${entry.pageDir}`);
	}
	const receiptPaths = collectReceiptPathsUnder(entry.pageDir);
	const verified = receiptPaths
		.map((p) => {
			try {
				return {
					path: p,
					info: parseVerifiedReceipt(entry.pageKey, p, entry.runId, true),
					mtimeMs: statSync(p).mtimeMs
				};
			} catch {
				return null;
			}
		})
		.filter((x): x is { path: string; info: NonNullable<ReturnType<typeof parseVerifiedReceipt>>; mtimeMs: number } =>
			Boolean(x?.info)
		)
		.sort((a, b) => b.mtimeMs - a.mtimeMs);

	const chosen = verified.find((v) =>
		v.info.codeSha256.toLowerCase().startsWith(entry.expectedHashPrefix)
	);
	if (!chosen) {
		throw new Error(
			`STOP: ${entry.pageKey}(${entry.runId}) has no verified passed receipt matching bundle hash prefix ${entry.expectedHashPrefix}`
		);
	}
	const receipt = JSON.parse(readFileSync(chosen.path, 'utf8')) as {
		actions?: Array<{ action?: string; stepId?: string; request?: Record<string, unknown> }>;
	};
	// Walk resume chain from chosen receipt up to base pageDir for exact module-tests:invoke bundle
	let codeText = '';
	let curDir = dirname(chosen.path);
	while (true) {
		const rp = join(curDir, 'run-receipt.json');
		if (existsSync(rp)) {
			const r = JSON.parse(readFileSync(rp, 'utf8')) as typeof receipt;
			const act = [...(r.actions ?? [])]
				.reverse()
				.find(
					(a) =>
						a.action === 'module-tests:invoke' &&
						typeof a.request?.['part'] === 'string' &&
						sha256(a.request['part'] as string) === chosen.info.codeSha256
				);
			if (act && typeof act.request?.['part'] === 'string') {
				codeText = act.request['part'];
				break;
			}
		}
		if (!curDir.split('/').pop()?.startsWith('resume-')) break;
		const parent = dirname(curDir);
		if (parent === curDir) break;
		curDir = parent;
	}
	if (!codeText || sha256(codeText) !== chosen.info.codeSha256) {
		throw new Error(
			`STOP: ${entry.pageKey}(${entry.runId}) exact bundle bytes missing for hash ${chosen.info.codeSha256.slice(0, 12)}`
		);
	}

	const bag = findMatchingResumeBag(entry.pageDir, chosen.info.codeSha256);
	const wiringPath = [join(dirname(chosen.path), 'ui-wiring.json'), join(entry.pageDir, 'ui-wiring.json')].find(
		(p) => existsSync(p)
	);
	const wiring = wiringPath
		? (JSON.parse(readFileSync(wiringPath, 'utf8')) as { states?: StateSpec[] })
		: ((bag?.['approvedPlan'] as { uiWiring?: { states?: StateSpec[] } } | undefined)?.uiWiring);
	if (!wiring?.states?.length) {
		throw new Error(`STOP: ${entry.pageKey}(${entry.runId}) missing stored states in ui-wiring.json / resume-state.json`);
	}

	const tfLivePath = [
		join(dirname(chosen.path), 'sub-factories/TestFactory/live/run-receipt.json'),
		join(entry.pageDir, 'sub-factories/TestFactory/live/run-receipt.json')
	].find((p) => existsSync(p));
	const tfLiveRaw = tfLivePath ? readFileSync(tfLivePath, 'utf8') : '';
	const receiptRaw = readFileSync(chosen.path, 'utf8');
	const receiptObj = JSON.parse(receiptRaw) as {
		reusedComponents?: Array<{ commit?: string }>;
	};
	let planCommit = String(
		bag?.['planCommit'] ??
			receiptObj.reusedComponents?.find((c) => typeof c.commit === 'string' && /^[a-f0-9]{40}$/.test(c.commit))
				?.commit ??
			receiptRaw.match(/"planCommit"\s*:\s*"([a-f0-9]{40})"/)?.[1] ??
			tfLiveRaw.match(/"planCommit"\s*:\s*"([a-f0-9]{40})"/)?.[1] ??
			''
	);
	if (!planCommit) {
		const idxPath = [
			join(dirname(chosen.path), 'proof-artifacts/index.json'),
			join(entry.pageDir, 'proof-artifacts/index.json')
		].find((p) => existsSync(p));
		const pinPrefix = idxPath
			? readFileSync(idxPath, 'utf8').match(/ui-build:([a-f0-9]{12}):/)?.[1]
			: undefined;
		if (pinPrefix) {
			try {
				planCommit = execFileSync(
					'git',
					['-C', LOCAL_REPO_ROOT, 'rev-parse', '--verify', `${pinPrefix}^{commit}`],
					{ encoding: 'utf8' }
				).trim();
			} catch {
				// leave empty -> fails closed below
			}
		}
	}
	const planSha256 = String(
		bag?.['planSha256'] ??
			tfLiveRaw.match(/"planSha256"\s*:\s*"([a-f0-9]{64})"/)?.[1] ??
			receiptRaw.match(/"planSha256"\s*:\s*"([a-f0-9]{64})"/)?.[1] ??
			''
	);
	let planPath: string | undefined = typeof bag?.['planPath'] === 'string' ? bag['planPath'] : undefined;
	if (!planPath && planCommit && planSha256) {
		try {
			const treePaths = execFileSync(
				'git',
				['-C', LOCAL_REPO_ROOT, 'ls-tree', '-r', '--name-only', planCommit, '--', 'output/build-plans'],
				{ encoding: 'utf8' }
			)
				.split(/\r?\n/)
				.filter((p) => p.endsWith('/plan.json'));
			for (const cand of treePaths) {
				const blob = execFileSync('git', ['-C', LOCAL_REPO_ROOT, 'show', `${planCommit}:${cand}`]);
				if (sha256(blob) === planSha256) {
					planPath = cand;
					break;
				}
			}
		} catch {
			// leave undefined if pin repo does not have planCommit
		}
	}
	if (!planCommit || !planSha256) {
		throw new Error(`STOP: ${entry.pageKey}(${entry.runId}) missing planCommit or planSha256`);
	}

	const parsedBundle = JSON.parse(codeText) as { files: Array<{ path: string; content: string }> };
	const bundlePaths = new Set(parsedBundle.files.map((f) => f.path));
	const prepared = (bag?.['prepared-targets'] as PreparedTarget[] | undefined) ??
		parsedBundle.files
			.filter((f) => f.path.endsWith('.svelte'))
			.map((f) => {
				const part = f.path.split('/').pop()!.replace(/\.svelte$/, '');
				return {
					part,
					componentName: part,
					target: f.path,
					path: f.path,
					sharedDependencies: [],
					planSha256,
					content: part
				};
			});
	const judgeRows =
		(bag?.['judge-rows'] as UiPartTransportInput['judge-rows'] | undefined) ??
		prepared.map((r) => ({ ...r, status: 'pending-review' }));
	const rawModRes = bag?.['module-test-result'] as
		| (UiPartTransportInput['module-test-result'] & { codeSha256?: string })
		| undefined;
	const moduleTestResult =
		rawModRes && rawModRes.codeSha256 === chosen.info.codeSha256
			? rawModRes
			: {
					ok: true,
					passed: true,
					parts: prepared.map((p) => p.part),
					paths: parsedBundle.files.map((f) => f.path),
					codeSha256: chosen.info.codeSha256
				};

	const targetParts = prepared.filter((p) => bundlePaths.has(p.target) && p.target.endsWith('.svelte'));
	if (!targetParts.length) {
		throw new Error(`STOP: ${entry.pageKey}(${entry.runId}) has no target .svelte parts in bundle`);
	}

	return {
		codeSha256: chosen.info.codeSha256,
		codeText,
		planCommit,
		planSha256,
		planPath,
		prepared,
		judgeRows,
		moduleTestResult,
		states: wiring.states.filter((s) => !s.notApplicable && Boolean(s.shows)),
		targetParts
	};
}

function isSidecarComplete(
	sidecarDir: string,
	bundleSha256: string,
	commandCommit: string,
	expectedParts: PreparedTarget[]
): boolean {
	const indexPath = join(sidecarDir, 'index.json');
	if (!existsSync(indexPath)) return false;
	try {
		const idx = JSON.parse(readFileSync(indexPath, 'utf8')) as SidecarIndex;
		if (idx.bundleSha256 !== bundleSha256 || idx.commandCommit !== commandCommit) return false;
		const byPart = new Map(idx.parts.map((p) => [p.part, p]));
		for (const expected of expectedParts) {
			const got = byPart.get(expected.part);
			if (!got || !got.screenshots.length) return false;
			if (isStandaloneComponent(expected.target, expected.part) && got.componentFraming !== 'natural') {
				return false;
			}
			if (
				(expected.part === 'AskAnswerForm' || expected.part === 'VaultRequestCard') &&
				got.propsSource !== 'sample props'
			) {
				return false;
			}
			for (const shot of got.screenshots) {
				const abs = join(sidecarDir, shot.path);
				if (!existsSync(abs) || sha256(readFileSync(abs)) !== shot.sha256) return false;
			}
		}
		return true;
	} catch {
		return false;
	}
}

const resolvedHost = resolveUiPartTransportHost();
if (isUiPartTesterHost()) {
	console.error('STOP: retake-topleft-previews.ts must run on the sending primary Mac, not the tester host.');
	process.exit(2);
}
const commandCommit =
	process.env.HARNESS_UI_COMMAND_COMMIT?.trim() ||
	execFileSync('git', ['-C', REPO_ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

const entries = readAcceptedEntries();
const summary: Array<{
	pageKey: string;
	runId: string;
	bundleSha256: string;
	parts: number;
	states: number;
	status: 'dry-ok' | 'resumed-skip' | 'retaken';
}> = [];

for (const entry of entries) {
	checkLoadLimit(resolvedHost);
	const loaded = loadExactAcceptedBundle(entry);
	const sidecarDir = join(entry.pageDir, SIDECAR_DIR_NAME);
	const selectedParts = onlyComponents
		? loaded.targetParts.filter((p) => isStandaloneComponent(p.target, p.part))
		: loaded.targetParts;
	if (!selectedParts.length) continue;

	if (isSidecarComplete(sidecarDir, loaded.codeSha256, commandCommit, selectedParts)) {
		summary.push({
			pageKey: entry.pageKey,
			runId: entry.runId,
			bundleSha256: loaded.codeSha256.slice(0, 12),
			parts: selectedParts.length,
			states: loaded.states.length,
			status: 'resumed-skip'
		});
		continue;
	}

	const partInputs: Array<{
		part: PreparedTarget;
		input: UiPartTransportInput;
		usedSample: boolean;
		naturalFraming: boolean;
	}> = [];
	for (const part of selectedParts) {
		let usedSample = false;
		const naturalFraming = isStandaloneComponent(part.target, part.part);
		const stateBatch = loaded.states
			.map((st) => {
				const rawProps = st.fixtureProps?.[part.target] ?? st.fixtureProps?.[part.part];
				if (!rawProps || typeof rawProps !== 'object') return null;
				const resolved = naturalFraming
					? sampleComponentPropsForState(part.part, st.name, rawProps)
					: { props: rawProps, usedSample: false };
				if (resolved.usedSample) usedSample = true;
				return {
					state: st.name,
					visualFixture: buildSignedVisualFixture({
						part: part.part,
						target: part.target,
						state: st.name,
						planSha256: loaded.planSha256,
						props: resolved.props,
						entry: st,
						...(st.reach ? { reach: st.reach as never } : {})
					})
				};
			})
			.filter((x): x is NonNullable<typeof x> => Boolean(x));

		if (!stateBatch.length) {
			throw new Error(
				`STOP: ${entry.pageKey}(${entry.runId}) part ${part.part} has 0 applicable state fixtures`
			);
		}
		const input: UiPartTransportInput = {
			part: part.part,
			target: part.target,
			planCommit: loaded.planCommit,
			planSha256: loaded.planSha256,
			...(loaded.planPath ? { planPath: loaded.planPath } : {}),
			'prepared-targets': loaded.prepared,
			'judge-rows': loaded.judgeRows,
			'ui-part-code': loaded.codeText,
			'module-test-result': loaded.moduleTestResult,
			stateBatch
		};
		verifyUiPartProof(input);
		partInputs.push({ part, input, usedSample, naturalFraming });
	}

	if (dryRun) {
		summary.push({
			pageKey: entry.pageKey,
			runId: entry.runId,
			bundleSha256: loaded.codeSha256.slice(0, 12),
			parts: partInputs.length,
			states: loaded.states.length,
			status: 'dry-ok'
		});
		continue;
	}

	// Live retake: one part at a time, checksum protected files before/after
	const protectedBefore = snapshotProtectedFiles(entry.pageDir);
	const outParts: SidecarIndex['parts'] = [];
	mkdirSync(sidecarDir, { recursive: true });

	for (const { part, input, usedSample, naturalFraming } of partInputs) {
		checkLoadLimit(resolvedHost);
		const tmpOut = mkdtempSync(join(tmpdir(), `retake-topleft-${part.part}-`));
		try {
			const res = await runUiPartOverTransport(input, {
				outDir: tmpOut,
				localRepoRoot: LOCAL_REPO_ROOT,
				remoteRepoDir: REMOTE_REPO_DIR,
				commandCommit
			});
			const rawShots = (res['screenshots'] as Array<Record<string, unknown>>) ?? [];
			const savedShots: SidecarShot[] = [];
			for (const shot of rawShots) {
				const state = String(shot['state'] ?? 'populated');
				const viewport =
					String(shot['viewport'] ?? '') ||
					(shot['width'] === 1440 ? 'desktop' : shot['width'] === 768 ? 'tablet' : 'phone');
				const srcPath = String(shot['path'] ?? '');
				const absSrc = srcPath.startsWith('/') ? srcPath : join(tmpOut, srcPath);
				const relDest = join(part.part, state, `${viewport}.png`);
				const absDest = join(sidecarDir, relDest);
				mkdirSync(dirname(absDest), { recursive: true });
				const rawBytes = readFileSync(absSrc);
				if (shot['sha256'] && sha256(rawBytes) !== shot['sha256']) {
					throw new Error(`Downloaded PNG sha256 mismatch for ${part.part}/${state}/${viewport}`);
				}
				let outBytes = rawBytes;
				let outWidth = Number(shot['width']);
				let outHeight = Number(shot['height']);
				if (naturalFraming) {
					const cropped = await cropComponentToNaturalSize(rawBytes, 24);
					outBytes = cropped.buffer;
					outWidth = cropped.width;
					outHeight = cropped.height;
				}
				writeFileSync(absDest, outBytes);
				const digest = sha256(outBytes);
				savedShots.push({
					part: part.part,
					state,
					viewport,
					width: outWidth,
					height: outHeight,
					path: relative(sidecarDir, absDest),
					sha256: digest,
					capturedHost: String(shot['capturedHost'] ?? resolvedHost)
				});
			}
			outParts.push({
				part: part.part,
				target: part.target,
				propsSource: usedSample ? 'sample props' : 'plan fixture',
				componentFraming: naturalFraming ? 'natural' : 'viewport',
				transportRoute: typeof res['transportRoute'] === 'string' ? res['transportRoute'] : undefined,
				screenshots: savedShots
			});
		} finally {
			rmSync(tmpOut, { recursive: true, force: true });
		}
	}

	const indexPath = join(sidecarDir, 'index.json');
	let mergedParts = outParts;
	if (onlyComponents && existsSync(indexPath)) {
		try {
			const prev = JSON.parse(readFileSync(indexPath, 'utf8')) as SidecarIndex;
			if (prev.bundleSha256 === loaded.codeSha256) {
				const replaced = new Set(outParts.map((p) => p.part));
				mergedParts = [...prev.parts.filter((p) => !replaced.has(p.part)), ...outParts];
			}
		} catch {
			// overwrite broken index
		}
	}

	const indexData: SidecarIndex = {
		pageKey: entry.pageKey,
		runId: entry.runId,
		bundleSha256: loaded.codeSha256,
		planCommit: loaded.planCommit,
		planSha256: loaded.planSha256,
		commandCommit,
		retakenAt: new Date().toISOString(),
		host: resolvedHost,
		parts: mergedParts
	};
	writeFileSync(indexPath, JSON.stringify(indexData, null, 2) + '\n');
	assertProtectedFilesUnchanged(entry.pageDir, protectedBefore);

	summary.push({
		pageKey: entry.pageKey,
		runId: entry.runId,
		bundleSha256: loaded.codeSha256.slice(0, 12),
		parts: outParts.length,
		states: loaded.states.length,
		status: 'retaken'
	});
}

console.log(
	JSON.stringify(
		{
			dryRun,
			host: resolvedHost,
			commandCommit: commandCommit.slice(0, 11),
			totalPages: summary.length,
			summary
		},
		null,
		2
	)
);
