#!/usr/bin/env bun
import { stageDetails } from '../../../packages/hub/src/lib/preview/github-explorer/stageDetails';
import { stageExplorer } from '../../../packages/hub/src/lib/preview/github-explorer/stageExplorer';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { buildV7PageActionPlan } from '../../../src/commands/development-tooling/factory-command/v7PreviewActions';
import { collectReceiptPathsUnder, parseVerifiedReceipt, type VerifiedReceiptInfo } from '../../../src/commands/development-tooling/factory-command/v7PreviewReceipt';
import { materializePinnedReusedImports } from '../../../src/commands/development-tooling/factory-command/v7PreviewReusedPaths';
import { buildRealOperationFactoryCatalog, toPlainWords } from '../../../src/commands/development-tooling/factory-command/v12ExplorerCatalog';
import {
	buildV13FactoryDetails,
	buildV13PartGallery,
	materializeV13FactorySheetPreviews,
	parseComponentContractFromReceipt,
	readV13PartContractFromPin,
	toV13DetailPreview,
	validateV13DetailData
} from '../../../src/commands/development-tooling/factory-command/v13ExplorerDetailData';
import { verifyBuiltWorker, type BuiltWorkerCheckResult } from '../../../packages/hub/scripts/verify-built-worker';
import { scanRetiredPaths } from '../../../packages/hub/scripts/verify-retired-paths';

const ROOT = resolve(import.meta.dir, '../../..');
// Only explicitly connected preview builds use the linked Mac. Never log its public pin.
const connectedFeedback = process.argv.includes('--linked-feedback');
function feedbackBuildEnv() {
	const { VITE_HUB_FEEDBACK_HOST, VITE_HUB_FEEDBACK_MOCK, ...env } = process.env;
	if (!connectedFeedback) return env;
	if (!/^[a-f0-9]{40}$/.test(VITE_HUB_FEEDBACK_HOST ?? '') || VITE_HUB_FEEDBACK_MOCK)
		throw new Error('Linked feedback requires a valid local Mac pin and no simulation');
	return { ...env, VITE_HUB_FEEDBACK_HOST };
}

const COMPONENT_PROP_DESCRIPTIONS: Record<string, Record<string, string>> = (() => {
	const p = join(ROOT, 'output/ember/opus/component-prop-descriptions-v13.json');
	if (!existsSync(p)) return {};
	try {
		return JSON.parse(readFileSync(p, 'utf8')) as Record<string, Record<string, string>>;
	} catch {
		return {};
	}
})();

function applyComponentPropDescriptions<T extends { name: string; type: string; description: string }>(
	componentName: string,
	rows: T[]
): T[] {
	const map = COMPONENT_PROP_DESCRIPTIONS[componentName];
	if (!map) return rows;
	return rows.map((row) => {
		const isMissing = !row.description || /^not described$/i.test(row.description.trim());
		const plain = map[row.name];
		return isMissing && plain ? { ...row, description: plain } : row;
	});
}

function formatReadableGalleryTime(iso: string | undefined): string {
	if (!iso) return 'Recorded build';
	const ms = Date.parse(iso);
	if (!Number.isFinite(ms)) return iso;
	return new Date(ms).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

function shapeV13Gallery<T extends { state: string; stateTitle: string; missing?: boolean; capturedAt?: string; build?: string; caption?: string; note?: string; rawBuildId?: string }>(
	rawGallery: T[]
): {
	gallery: Array<T & { rawCapturedAt?: string }>;
	missingStates: Array<{ id: string; title: string; reason: string }>;
} {
	const byState = new Map<string, T[]>();
	for (const item of rawGallery) {
		const list = byState.get(item.state) ?? [];
		list.push(item);
		byState.set(item.state, list);
	}
	const capturedGroups: Array<[string, T[]]> = [];
	const missingStates: Array<{ id: string; title: string; reason: string }> = [];
	for (const [stateId, items] of byState.entries()) {
		const hasAnyCapture = items.some((it) => !it.missing);
		if (hasAnyCapture) {
			capturedGroups.push([stateId, items.filter((it) => !it.missing)]);
		} else {
			missingStates.push({
				id: stateId,
				title: items[0]?.stateTitle ?? toPlainWords(stateId),
				reason: 'No captures recorded yet.'
			});
		}
	}
	// States WITH pictures first, with Populated at the top.
	capturedGroups.sort(([a], [b]) => {
		const rank = (s: string) => (s.toLowerCase() === 'populated' ? 0 : 1);
		return rank(a) - rank(b);
	});
	const gallery: Array<T & { rawCapturedAt?: string }> = [];
	for (const [, items] of capturedGroups) {
		for (const item of items) {
			if (item.missing) {
				gallery.push(item);
				continue;
			}
			const rawCapturedAt = item.capturedAt;
			const readable = formatReadableGalleryTime(rawCapturedAt);
			const hasCleanCaption = typeof item.caption === 'string' && /^Build\s+/.test(item.caption);
			gallery.push({
				...item,
				build: hasCleanCaption ? item.build : readable,
				capturedAt: readable,
				caption: hasCleanCaption ? item.caption : `Build · ${readable}`,
				note: hasCleanCaption ? (item.note ?? item.caption) : `Build · ${readable}`,
				...(rawCapturedAt ? { rawCapturedAt } : {})
			});
		}
	}
	return { gallery, missingStates };
}
const WORKTREE_DIR = '/private/tmp/hub-live2-62m56d-' + process.pid;
const PIN_WORK_DIR = '/private/tmp/hub-build-pins/pin-work';

// Installed app 11d4d0b7ec8 includes #2041 and #2042. Hidden comparison 213/213 on ztnjj1.
// A build is only a candidate until its own immutable package passes browser and privacy proof.
const LIVE2_INSTALLED = true;
const LIVE2_GREEN: readonly string[] = [
	'NeedsYouList', 'NeedsYouAnswer', 'Agents', 'Plans', 'Reminders', 'Home', 'ChiefOfStaffWidget', 'Tasks'
];
const IS_REAL = process.argv.includes('--real');
const IS_TRIAL = process.argv.includes('--trial') || !IS_REAL;
const DEFAULT_LIVE_DEPLOY = process.argv.includes('--default-live');
const allowArgIdx = process.argv.indexOf('--allow-pages');
let ALLOWED_PAGES: Set<string> | null =
	allowArgIdx >= 0 && process.argv[allowArgIdx + 1]
		? new Set(process.argv[allowArgIdx + 1].split(',').map((s) => s.trim()).filter(Boolean))
		: null;
const pinReceiptArgIdx = process.argv.indexOf('--pin-receipt');
const PINNED_RECEIPTS = new Map<string, string>();
const EXPECTED_HASHES = new Map<string, string>();
const PART_SOURCE_VERSION = new Map<string, string>();
if (pinReceiptArgIdx >= 0 && process.argv[pinReceiptArgIdx + 1]) {
	for (const entry of process.argv[pinReceiptArgIdx + 1].split(',')) {
		const eq = entry.indexOf('=');
		if (eq > 0) {
			const k = entry.slice(0, eq).trim();
			PINNED_RECEIPTS.set(k, entry.slice(eq + 1).trim());
			PART_SOURCE_VERSION.set(k, 'kept from v12.1');
		}
	}
}
for (let i = 0; i < process.argv.length; i += 1) {
	if ((process.argv[i] !== '--accepted-file' && process.argv[i] !== '--accepted-list') || !process.argv[i + 1]) continue;
	for (const rawFile of process.argv[i + 1].split(',').map((s) => s.trim()).filter(Boolean)) {
		const absPath = resolve(rawFile);
		if (!existsSync(absPath)) {
			throw new Error(`--accepted-file not found: ${absPath}`);
		}
		const isV13File = /(?:^|\/)v13\.txt$/.test(absPath);
		if (!ALLOWED_PAGES) ALLOWED_PAGES = new Set<string>();
		for (const rawLine of readFileSync(absPath, 'utf8').split(/\r?\n/)) {
			const line = rawLine.replace(/#.*$/, '').trim();
			if (!line) continue;
			const parts = line.split(/\s+/);
			const pageName = parts[0];
			const runRef = parts[1];
			const expectedSha = parts[2];
			if (!pageName || !runRef) continue;
			const normalizedPin =
				runRef.endsWith(`/${pageName}`) || runRef.includes(`/${pageName}/`)
					? runRef
					: `${runRef}/${pageName}`;
			ALLOWED_PAGES.add(pageName);
			PINNED_RECEIPTS.set(pageName, normalizedPin);
			PART_SOURCE_VERSION.set(pageName, isV13File ? 'v13' : 'kept from v12.1');
			if (expectedSha) EXPECTED_HASHES.set(pageName, expectedSha.toLowerCase());
		}
	}
}
if (ALLOWED_PAGES) {
	for (const k of PINNED_RECEIPTS.keys()) ALLOWED_PAGES.add(k);
}
const outArgIdx = process.argv.indexOf('--out');
const OUT_DIR =
	outArgIdx >= 0 && process.argv[outArgIdx + 1]
		? resolve(process.argv[outArgIdx + 1])
		: IS_TRIAL
			? join(ROOT, 'output/v7-trial')
			: '';

if (IS_REAL && !OUT_DIR) {
	throw new Error('Pass --out <dir> with --real');
}
if (IS_TRIAL && OUT_DIR.includes('preview-artifacts') && !OUT_DIR.endsWith('-trial') && !OUT_DIR.includes('rehearsal-')) {
	throw new Error('Refusing --trial inside non-trial preview-artifacts directory');
}
const RELEASE_TAG_MATCH = /(?:^|\/|-)(?:rehearsal-)?(v\d+(?:\.\d+)?(?:-(?:rc|live)\d+)?)(?:-trial|-candidate)?$/.exec(OUT_DIR);
const RELEASE_TAG = RELEASE_TAG_MATCH ? RELEASE_TAG_MATCH[1] : 'v13';

interface PageSpec {
	page: string;
	slug: string;
	route: string;
	svelteDir: string;
	label: string;
	/** True when live even without SyncHubTables (Projects/Tasks). */
	hasLiveWriter: boolean;
	/** True when SyncHubTables (POST /api/sync/hub-tables) populates its D1 table. */
	syncedByHubTables?: boolean;
	defaultEndpoint?: string;
	responseKey?: string;
}

const PAGE_SPECS: readonly PageSpec[] = [
	{ page: 'Home', slug: 'home', route: '/home', svelteDir: 'home', label: 'Home', hasLiveWriter: false },
	{ page: 'NeedsYouList', slug: 'needs-you', route: '/needs-you', svelteDir: 'needs-you', label: 'Needs you', hasLiveWriter: false, syncedByHubTables: true, defaultEndpoint: '/api/needs-you', responseKey: 'asks' },
	{ page: 'NeedsYouAnswer', slug: 'needs-you/[itemId]', route: '/needs-you/:itemId', svelteDir: 'needs-you/[itemId]', label: 'Answer', hasLiveWriter: false, syncedByHubTables: true, defaultEndpoint: '/api/needs-you', responseKey: 'asks' },
	{ page: 'Tasks', slug: 'tasks', route: '/tasks', svelteDir: 'tasks', label: 'Tasks', hasLiveWriter: true, syncedByHubTables: true, defaultEndpoint: '/api/tasks', responseKey: 'tasks' },
	{ page: 'TaskDetail', slug: 'tasks/[id]', route: '/tasks/:id', svelteDir: 'tasks/[id]', label: 'Task detail', hasLiveWriter: true, syncedByHubTables: true, defaultEndpoint: '/api/tasks/:id' },
	{ page: 'Reminders', slug: 'reminders', route: '/reminders', svelteDir: 'reminders', label: 'Reminders', hasLiveWriter: false, syncedByHubTables: true, defaultEndpoint: '/api/reminders', responseKey: 'reminders' },
	{ page: 'Agents', slug: 'agents', route: '/agents', svelteDir: 'agents', label: 'Agents', hasLiveWriter: false, syncedByHubTables: true, defaultEndpoint: '/api/agents', responseKey: 'agents' },
	{ page: 'Projects', slug: 'projects', route: '/projects', svelteDir: 'projects', label: 'Projects', hasLiveWriter: true, defaultEndpoint: '/api/projects', responseKey: 'projects' },
	{ page: 'ProjectDetail', slug: 'projects/[id]', route: '/projects/:id', svelteDir: 'projects/[id]', label: 'Project detail', hasLiveWriter: true, defaultEndpoint: '/api/projects/:id' },
	{ page: 'Scheduled', slug: 'scheduled', route: '/scheduled', svelteDir: 'scheduled', label: 'Scheduled', hasLiveWriter: false, syncedByHubTables: true, defaultEndpoint: '/api/scheduled', responseKey: 'runs' },
	{ page: 'Plans', slug: 'plans', route: '/plans', svelteDir: 'plans', label: 'Plans', hasLiveWriter: false, syncedByHubTables: true, defaultEndpoint: '/api/plans', responseKey: 'plans' },
	{ page: 'Settings', slug: 'settings', route: '/settings', svelteDir: 'settings', label: 'Settings', hasLiveWriter: false },
	{ page: 'Vault', slug: 'vault', route: '/vault', svelteDir: 'vault', label: 'Vault', hasLiveWriter: false, defaultEndpoint: '/api/vault/requests', responseKey: 'requests' },
	{ page: 'ProjectParts', slug: 'projects/[id]/parts', route: '/projects/:id/parts', svelteDir: 'projects/[id]/parts', label: 'Parts', hasLiveWriter: true, defaultEndpoint: '/api/projects/:id/parts/overview' },
	{ page: 'ProjectPages', slug: 'projects/[id]/parts/pages', route: '/projects/:id/parts/pages', svelteDir: 'projects/[id]/parts/pages', label: 'Pages', hasLiveWriter: true, defaultEndpoint: '/api/projects/:id/parts/pages', responseKey: 'parts' },
	{ page: 'ProjectPageDetail', slug: 'projects/[id]/parts/pages/[partId]', route: '/projects/:id/parts/pages/:partId', svelteDir: 'projects/[id]/parts/pages/[partId]', label: 'Page detail', hasLiveWriter: true, defaultEndpoint: '/api/projects/:id/parts/pages/:partId' },
	{ page: 'ProjectComponents', slug: 'projects/[id]/parts/components', route: '/projects/:id/parts/components', svelteDir: 'projects/[id]/parts/components', label: 'Components', hasLiveWriter: true, defaultEndpoint: '/api/projects/:id/parts/components', responseKey: 'parts' },
	{ page: 'ProjectComponentDetail', slug: 'projects/[id]/parts/components/[partId]', route: '/projects/:id/parts/components/:partId', svelteDir: 'projects/[id]/parts/components/[partId]', label: 'Component detail', hasLiveWriter: true, defaultEndpoint: '/api/projects/:id/parts/components/:partId' },
	{ page: 'ProjectFactories', slug: 'projects/[id]/parts/factories', route: '/projects/:id/parts/factories', svelteDir: 'projects/[id]/parts/factories', label: 'Factories', hasLiveWriter: true, defaultEndpoint: '/api/projects/:id/parts/factories', responseKey: 'parts' },
	{ page: 'ProjectFactoryDetail', slug: 'projects/[id]/parts/factories/[partId]', route: '/projects/:id/parts/factories/:partId', svelteDir: 'projects/[id]/parts/factories/[partId]', label: 'Factory detail', hasLiveWriter: true, defaultEndpoint: '/api/projects/:id/parts/factories/:partId' }
];

type ReceiptInfo = VerifiedReceiptInfo;

interface PlanBindingInfo {
	uiLocalFields: string[];
	fieldBindings: Array<{ prop: string; apiRequest?: string; factory: string; step: string }>;
	actionBindings: Array<{ prop: string; label?: string; route?: string; apiRequest?: string; factory: string; step: string }>;
	populatedProps: Record<string, any>;
}

function receiptMatchesExpectedHash(r: ReceiptInfo, page: string, expectedHash: string): boolean {
	const prefix = expectedHash.toLowerCase();
	if (r.codeSha256.toLowerCase().startsWith(prefix)) return true;
	const primarySvelte = r.files.find((f) => f.path.endsWith(`/${page}.svelte`) || f.path.endsWith('.svelte'));
	if (!primarySvelte) return false;
	const fileSha = createHash('sha256').update(primarySvelte.content).digest('hex');
	return fileSha.toLowerCase().startsWith(prefix);
}

function findNewestReceipt(page: string, requireFullPass: boolean): ReceiptInfo | null {
	const buildsRoot = join(ROOT, 'output/ember/opus/builds');
	if (!existsSync(buildsRoot)) return null;
	const expectedHash = EXPECTED_HASHES.get(page);
	const pinnedSub = PINNED_RECEIPTS.get(page);
	if (pinnedSub) {
		const runTime = pinnedSub.split('/')[0] ?? 'pinned';
		const pinDir = join(buildsRoot, pinnedSub);
		const candidatePaths = collectReceiptPathsUnder(pinDir);
		const mustPass = requireFullPass || Boolean(expectedHash);
		const parsed: ReceiptInfo[] = [];
		for (const p of candidatePaths) {
			try {
				const r = parseVerifiedReceipt(page, p, runTime, mustPass);
				if (r) parsed.push(r);
			} catch {
				// skip incomplete/mismatched sibling receipts while searching nested resume folders
			}
		}
		const filtered = expectedHash
			? parsed.filter((r) => r.fullPassed && receiptMatchesExpectedHash(r, page, expectedHash))
			: parsed;
		filtered.sort((a, b) => Number(b.fullPassed) - Number(a.fullPassed) || b.mtimeMs - a.mtimeMs);
		if (filtered.length === 0) {
			throw new Error(
				expectedHash
					? `Accepted receipt for ${page} (${pinnedSub}) has no PASSED live receipt matching codeSha256 prefix ${expectedHash} (checked ${candidatePaths.length} receipt(s))`
					: `Pinned receipt for ${page} (${pinnedSub}) did not pass verification`
			);
		}
		return filtered[0];
	}
	const found: ReceiptInfo[] = [];
	for (const runDir of readdirSync(buildsRoot)) {
		for (const sub of [join(runDir, page), join(runDir, '_fallback_hydrogen', page)]) {
			for (const p of collectReceiptPathsUnder(join(buildsRoot, sub))) {
				try {
					const c = parseVerifiedReceipt(page, p, runDir, requireFullPass);
					if (c) found.push(c);
				} catch {
					// ignore broken candidates during scan
				}
			}
		}
	}
	found.sort((a, b) => Number(b.fullPassed) - Number(a.fullPassed) || b.mtimeMs - a.mtimeMs);
	return found[0] ?? null;
}

function loadPartPreviewManifest(): Record<string, { scenario: string; state: string; viewport: string; sha256: string; thumbUrl: string; fullUrl: string }> {
	const p = join(ROOT, 'packages/hub/src/lib/generated/partPreviewManifest.json');
	if (!existsSync(p)) return {};
	try {
		return JSON.parse(readFileSync(p, 'utf8'));
	} catch {
		return {};
	}
}

function enrichExplorerSamplePreviews(page: string, populatedProps: Record<string, any>): void {
	if (!['ProjectParts', 'ProjectPages', 'ProjectComponents', 'ProjectPageDetail', 'ProjectComponentDetail'].includes(page)) return;
	const manifest = loadPartPreviewManifest();
	const pageEntries = Object.entries(manifest).filter(([k]) => k.endsWith('Page') || k.startsWith('Project'));
	const compEntries = Object.entries(manifest).filter(([k]) => !k.endsWith('Page') && !k.startsWith('Project'));
	let pi = 0;
	let ci = 0;
	const attach = (row: any, kindHint?: string) => {
		if (!row || typeof row !== 'object') return;
		const k = String(row.kind ?? kindHint ?? '').toLowerCase();
		if (k === 'factory') return;
		const byName = manifest[String(row.name ?? '')] ?? manifest[String(row.title ?? '')];
		if (byName) {
			row.preview = byName;
			return;
		}
		const pool = k === 'component' ? compEntries : pageEntries;
		if (pool.length) {
			const idx = k === 'component' ? ci++ % pool.length : pi++ % pool.length;
			row.preview = pool[idx][1];
		}
	};
	if (Array.isArray(populatedProps.parts2)) {
		const hint = page === 'ProjectComponents' ? 'component' : 'page';
		for (const row of populatedProps.parts2) attach(row, hint);
	}
	if (Array.isArray(populatedProps.overview?.changedParts)) {
		for (const row of populatedProps.overview.changedParts) attach(row);
	}
	if (populatedProps.part && typeof populatedProps.part === 'object') {
		attach(populatedProps.part, page === 'ProjectComponentDetail' ? 'component' : 'page');
	}
}

function readPlanBindings(page: string, receipt?: ReceiptInfo | null): PlanBindingInfo {
	const pinPath = join(ROOT, 'output/ember/opus/pins', `${page}.input.json`);
	const empty: PlanBindingInfo = { uiLocalFields: [], fieldBindings: [], actionBindings: [], populatedProps: {} };
	if (!existsSync(pinPath)) return empty;
	try {
		const raw = JSON.parse(readFileSync(pinPath, 'utf8'));
		let plan = raw.approvedPlan ?? raw;
		// When assembling an earlier pinned receipt, resolve its own historical plan from pins/hub-pages
		// so newer pins written concurrently never inject mismatched sample fixtures.
		if (receipt && raw.planPath && existsSync(PIN_WORK_DIR)) {
			try {
				const beforeSec = Math.floor(receipt.mtimeMs / 1000) + 60;
				const histCommit = execFileSync(
					'git',
					['-C', PIN_WORK_DIR, 'log', `--before=${beforeSec}`, '-n', '1', '--format=%H', '--', raw.planPath],
					{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
				).trim();
				if (histCommit) {
					const histText = execFileSync(
						'git',
						['-C', PIN_WORK_DIR, 'show', `${histCommit}:${raw.planPath}`],
						{ encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }
					);
					plan = JSON.parse(histText);
				}
			} catch {
				// fallback to current pin file
			}
		}
		const bindings: any[] = plan?.uiWiring?.bindings ?? [];
		const uiLocalFields = bindings
			.filter((b) => b?.kind === 'field' && b?.factory === 'ui-local' && b?.prop !== 'title' && b?.prop !== 'subtitle' && b?.prop !== 'countLabel' && b?.prop !== 'sampleMode')
			.map((b) => `${b.prop ?? b.label} (${b.step ?? 'ui-local'})`);
		const fieldBindings = bindings
			.filter((b) => b?.kind === 'field' && b?.prop)
			.map((b) => ({ prop: String(b.prop), apiRequest: b.apiRequest, factory: String(b.factory ?? ''), step: String(b.step ?? '') }));
		const actionBindings = bindings
			.filter((b) => b?.kind === 'action' && b?.prop)
			.map((b) => ({ prop: String(b.prop), label: typeof b.label === 'string' ? b.label : undefined, route: b.route, apiRequest: b.apiRequest, factory: String(b.factory ?? ''), step: String(b.step ?? '') }));
		const states: any[] = plan?.uiWiring?.states ?? [];
		const pop = states.find((s) => s?.name === 'populated') ?? states.find((s) => s?.fixtureProps);
		const populatedProps: Record<string, any> = {};
		if (pop?.fixtureProps) {
			for (const compProps of Object.values(pop.fixtureProps)) {
				if (compProps && typeof compProps === 'object') Object.assign(populatedProps, compProps);
			}
		}
		// Unwrap OpenAsk wrapper when HubNeedsYouAnswerPage / HubHomeChoices receives [{ id, options: [...] }]
		if (
			page === 'NeedsYouAnswer' &&
			Array.isArray(populatedProps.options) &&
			populatedProps.options.length > 0 &&
			Array.isArray(populatedProps.options[0]?.options)
		) {
			const firstAsk = populatedProps.options[0];
			if (!populatedProps.question && typeof firstAsk.question === 'string') {
				populatedProps.question = firstAsk.question;
			}
			populatedProps.options = firstAsk.options;
		}
		enrichExplorerSamplePreviews(page, populatedProps);
		return { uiLocalFields, fieldBindings, actionBindings, populatedProps };
	} catch {
		return empty;
	}
}

function prepareWorktree(): string {
	const headSha = execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
	if (existsSync(WORKTREE_DIR)) throw new Error('Refusing to reuse a build directory');
	execFileSync('git', ['-C', ROOT, 'worktree', 'add', '--detach', WORKTREE_DIR, headSha], { stdio: 'inherit' });

	// Symlink node_modules from ROOT to keep disk footprint tiny
	for (const rel of ['node_modules', 'packages/hub/node_modules', 'packages/reports/node_modules', 'packages/desktop/node_modules']) {
		const src = join(ROOT, rel);
		const dst = join(WORKTREE_DIR, rel);
		if (existsSync(src) && !existsSync(dst)) {
			symlinkSync(src, dst);
		}
	}

	// Remove retired SyncHubTables route + built-factory steps from preview worktree so neither server output nor Vite glob includes them.
	for (const retiredRel of ['packages/hub/src/routes/api/sync/hub-tables', 'output/built-factories/SyncHubTables']) {
		const retiredPath = join(WORKTREE_DIR, retiredRel);
		if (existsSync(retiredPath)) {
			rmSync(retiredPath, { recursive: true, force: true });
		}
	}

	// Apply v6 Google Sign-In Referrer-Policy fix (commit 75637cb63fb from harness-hub-next)
	const mwPath = join(WORKTREE_DIR, 'packages/hub/src/lib/development-tooling/server-hooks/HubResponsesMiddleware.ts');
	const mwSrc = readFileSync(mwPath, 'utf8').replace(
		"response.headers.set('Referrer-Policy', 'no-referrer');",
		"const html = (response.headers.get('Content-Type') ?? '').includes('text/html');\n\t\tresponse.headers.set('Referrer-Policy', html && !response.headers.has('Location') ? 'strict-origin-when-cross-origin' : 'no-referrer');"
	);
	writeFileSync(mwPath, mwSrc, 'utf8');

	const appHtmlPath = join(WORKTREE_DIR, 'packages/hub/src/app.html');
	let appHtml = readFileSync(appHtmlPath, 'utf8').replace(
		'<meta name="referrer" content="no-referrer" />',
		'<meta name="referrer" content="strict-origin-when-cross-origin" />'
	);
	if (!appHtml.includes('data-theme=')) {
		appHtml = appHtml.replace(/<html(\s|>)/, '<html data-theme="light"$1');
	}
	writeFileSync(appHtmlPath, appHtml, 'utf8');

	// Ensure root +layout.svelte does not double-wrap /preview routes with legacy HubShellHost/HubAgentDock
	const rootLayoutPath = join(WORKTREE_DIR, 'packages/hub/src/routes/+layout.svelte');
	const rootLayout = readFileSync(rootLayoutPath, 'utf8');
	if (!rootLayout.includes('isPreviewRoute') && !rootLayout.includes("startsWith('/preview')")) {
		const patchedLayout = rootLayout
			.replace(
				'<HubShellHost pathname={page.url.pathname}',
				"{#if page.url.pathname.startsWith('/preview')}\n\t{@render children()}\n{:else}\n<HubShellHost pathname={page.url.pathname}"
			)
			.replace(
				'{#if session.actor && docked}\n\t{#key session.actor.id}<HubAgentDock />{/key}\n{/if}',
				'{#if session.actor && docked}\n\t{#key session.actor.id}<HubAgentDock />{/key}\n{/if}\n{/if}'
			);
		writeFileSync(rootLayoutPath, patchedLayout, 'utf8');
	}

	return headSha;
}

function copyByteForByteFromReceipt(receipt: ReceiptInfo): string {
	let entryRel = '';
	for (const f of receipt.files) {
		const rel = f.path.replace(/^\/+/, '');
		const dst = join(WORKTREE_DIR, rel);
		mkdirSync(dirname(dst), { recursive: true });
		writeFileSync(dst, f.content, 'utf8');
		if (rel.endsWith(`${receipt.page}.svelte`) || rel.endsWith(`Hub${receipt.page}Page.svelte`) || rel.includes('/pages/')) {
			entryRel = rel;
		}
	}
	materializePinnedReusedImports({
		repoRoot: ROOT,
		worktreeDir: WORKTREE_DIR,
		page: receipt.page,
		files: receipt.files
	});
	return entryRel || receipt.files[0].path.replace(/^\/+/, '');
}

function ensurePageHeadingInWorktree(pageHeadingReceipt: ReceiptInfo | null): void {
	if (pageHeadingReceipt) {
		copyByteForByteFromReceipt(pageHeadingReceipt);
		return;
	}
	const src = join(PIN_WORK_DIR, 'packages/reports/src/built/components/PageHeading.svelte');
	const dst = join(WORKTREE_DIR, 'packages/reports/src/built/components/PageHeading.svelte');
	if (existsSync(src)) {
		mkdirSync(dirname(dst), { recursive: true });
		cpSync(src, dst);
	}
}

function svelteImportFromReports(relPath: string, fromDir?: string): string {
	if (relPath.startsWith('packages/reports/src/')) {
		return relPath.replace(/^packages\/reports\/src\//, '$reports/');
	}
	if (fromDir) {
		const rel = relative(fromDir, join(WORKTREE_DIR, relPath)).replace(/\\/g, '/');
		return rel.startsWith('.') ? rel : './' + rel;
	}
	return relPath;
}

async function generatePreviewRoutes(
	shellReceipt: ReceiptInfo,
	resolvedPages: Array<{
		spec: PageSpec;
		receipt: ReceiptInfo | null;
		ready: boolean;
		dataMode: 'live' | 'sample' | 'coming-soon';
		bindings: PlanBindingInfo;
		entryImport?: string;
	}>,
	shellModules?: { chiefWidgetImport?: string; stateFrameImport?: string; inlineNoticeImport?: string }
): void {
	const previewDir = join(WORKTREE_DIR, 'packages/hub/src/routes/preview');

	// Refresh static part previews BEFORE reading partPreviewManifest.json so newly accepted builds (e.g. Projects 034008) are baked into routes
	const collectScript = join(ROOT, 'packages/hub/scripts/collect-part-previews.ts');
	if (existsSync(collectScript)) {
		execFileSync('bun', ['run', collectScript], { cwd: ROOT, stdio: 'inherit' });
	}
	// Populate Explorer sample data from REAL repo contracts & REAL accepted parts in this release (zero invented parts)
	const realFactoryCatalog = buildRealOperationFactoryCatalog(ROOT);
	const manifest = loadPartPreviewManifest();
	const realPageTiles = resolvedPages
		.filter((p) => p.ready)
		.map((p) => {
			const compName = p.receipt?.files.find((f) => f.path.includes('/pages/'))?.path.split('/').pop()?.replace(/\.svelte$/, '') ?? p.spec.page;
			return {
				id: compName,
				name: compName,
				title: p.spec.label,
				kind: 'page',
				summary: `${p.spec.label} page (${p.spec.route}).`,
				preview: manifest[compName] ?? manifest[p.spec.page] ?? null
			};
		});
	const compNameSet = new Set<string>(['HubPagesShell', 'PageHeading']);
	for (const p of resolvedPages) {
		if (!p.ready || !p.receipt) continue;
		for (const f of p.receipt.files) {
			if (f.path.includes('/components/') && f.path.endsWith('.svelte')) {
				compNameSet.add(f.path.split('/').pop()!.replace(/\.svelte$/, ''));
			}
		}
	}
	const realComponentTiles = [...compNameSet].sort().map((name) => ({
		id: name,
		name,
		title: toPlainWords(name),
		kind: 'component',
		summary: `${toPlainWords(name)} UI component.`,
		preview: manifest[name] ?? null
	}));
	for (const p of resolvedPages) {
		if (!p.ready) continue;
		const orderedFactories = [...realFactoryCatalog.hubOperations, ...realFactoryCatalog.buildPipeline];
		const factoryTilesWithPreviews = orderedFactories.map((f) => ({
			...f,
			plainSummary: f.summary,
			stepNames: (f.steps ?? []).map((s: any) => toPlainWords(String(s.id ?? s.name ?? ''))),
			projectName: 'Reports Portal',
			...(manifest[f.id] ? { preview: manifest[f.id] } : {})
		}));
		if (p.spec.page === 'ProjectFactories') {
			p.bindings.populatedProps = {
				...p.bindings.populatedProps,
				projectName: 'Reports Portal',
				factories: factoryTilesWithPreviews,
				parts2: factoryTilesWithPreviews,
				hubOperationsCount: realFactoryCatalog.hubOperations.length,
				buildPipelineCount: realFactoryCatalog.buildPipeline.length
			};
		} else if (p.spec.page === 'ProjectPages') {
			p.bindings.populatedProps = {
				...p.bindings.populatedProps,
				projectName: 'Reports Portal',
				parts2: realPageTiles.map((t) => ({ ...t, projectName: 'Reports Portal' }))
			};
		} else if (p.spec.page === 'ProjectComponents') {
			p.bindings.populatedProps = {
				...p.bindings.populatedProps,
				projectName: 'Reports Portal',
				parts2: realComponentTiles.map((t) => ({ ...t, projectName: 'Reports Portal' }))
			};
		} else if (p.spec.page === 'ProjectParts' && p.bindings.populatedProps.overview) {
			p.bindings.populatedProps = {
				...p.bindings.populatedProps,
				projectName: 'Reports Portal',
				overview: {
					...p.bindings.populatedProps.overview,
					projectId: 'reports-portal',
					projectName: 'Reports Portal',
					counts: {
						pages: realPageTiles.length,
						components: realComponentTiles.length,
						factories: factoryTilesWithPreviews.length
					},
					pageCount: realPageTiles.length,
					componentCount: realComponentTiles.length,
					factoryCount: factoryTilesWithPreviews.length,
					changedParts: [
						...realPageTiles.slice(0, 4).map((t) => ({ ...t, category: 'pages', projectName: 'Reports Portal' })),
						...realComponentTiles.slice(0, 4).map((t) => ({ ...t, category: 'components', projectName: 'Reports Portal' })),
						...factoryTilesWithPreviews.slice(0, 4).map((t) => ({ ...t, category: 'factories', projectName: 'Reports Portal' }))
					]
				}
			};
		} else if (p.spec.page === 'ProjectPageDetail') {
			const galleryOutDir = join(ROOT, 'packages/hub/static/part-previews/gallery');
			const enrichedPages = await Promise.all(
				resolvedPages
					.filter((rp) => rp.ready && rp.receipt)
					.map(async (rp) => {
						const compName = rp.receipt!.files.find((f) => f.path.includes('/pages/'))?.path.split('/').pop()?.replace(/\.svelte$/, '') ?? rp.spec.page;
						const contract = readV13PartContractFromPin(ROOT, rp.spec.page);
						const { gallery: rawGallery } = await buildV13PartGallery({
							receiptPath: rp.receipt!.receiptPath,
							partName: compName,
							buildId: `${rp.receipt!.runTime}:${rp.receipt!.codeSha256.slice(0, 12)}`,
							releaseLabel: RELEASE_TAG,
							declaredStates: contract.states,
							outGalleryDir: galleryOutDir
						});
						const { gallery, missingStates } = shapeV13Gallery(rawGallery);
						return {
							id: compName,
							name: compName,
							title: rp.spec.label,
							kind: 'page',
							route: `/preview${rp.spec.route}`,
							projectName: 'Reports Portal',
							summary: `${rp.spec.label} page (${rp.spec.route}).`,
							composition: contract.composition,
							inputs: contract.inputs,
							outputs: contract.outputs,
							errors: contract.errors,
							contract: { inputs: contract.inputs, outputs: contract.outputs, errors: contract.errors },
							states: contract.states,
							preview: toV13DetailPreview(manifest[compName] ?? manifest[rp.spec.page] ?? null),
							gallery,
							missingStates
						};
					})
			);
			const pageDataErrors = validateV13DetailData({ pages: enrichedPages });
			if (pageDataErrors.length > 0) {
				throw new Error(`ProjectPageDetail data gate FAILED:\n${pageDataErrors.slice(0, 10).join('\n')}`);
			}
			const byId = Object.fromEntries(enrichedPages.map((t) => [t.id, t]));
			p.bindings.populatedProps = { ...p.bindings.populatedProps, projectName: 'Reports Portal', part: enrichedPages[0] ?? p.bindings.populatedProps.part, __samplePartsById: byId };
		} else if (p.spec.page === 'ProjectComponentDetail') {
			const galleryOutDir = join(ROOT, 'packages/hub/static/part-previews/gallery');
			const shellRec = typeof shell !== 'undefined' ? shell : findNewestReceipt('HubPagesShell', false);
			const headingRec = typeof pageHeading !== 'undefined' ? pageHeading : findNewestReceipt('PageHeading', false);
			const allReceipts: Array<{ pageKey: string; receipt: ReceiptInfo }> = [
				...(shellRec ? [{ pageKey: 'HubPagesShell', receipt: shellRec }] : []),
				...(headingRec ? [{ pageKey: 'PageHeading', receipt: headingRec }] : []),
				...resolvedPages.filter((rp) => rp.ready && rp.receipt).map((rp) => ({ pageKey: rp.spec.page, receipt: rp.receipt! }))
			];
			const enrichedComps = await Promise.all(
				realComponentTiles.map(async (t) => {
					const owner = allReceipts.find(
						(entry) =>
							entry.pageKey === t.name ||
							entry.receipt.files.some((f) => f.path.endsWith(`/${t.name}.svelte`))
					);
					const pinContract = readV13PartContractFromPin(ROOT, owner?.pageKey ?? t.name);
					const tsContract = owner
						? parseComponentContractFromReceipt(owner.receipt.files, t.name, ROOT)
						: { inputs: [], outputs: [], undescribedCount: 0 };
					const { gallery: rawGallery } = owner
						? await buildV13PartGallery({
								receiptPath: owner.receipt.receiptPath,
								partName: t.name,
								buildId: `${owner.receipt.runTime}:${owner.receipt.codeSha256.slice(0, 12)}`,
								releaseLabel: RELEASE_TAG,
								declaredStates: pinContract.states,
								outGalleryDir: galleryOutDir,
								componentGalleryClips: manifest[t.name]?.galleryClips
							})
						: { gallery: [] };
					const { gallery, missingStates } = shapeV13Gallery(rawGallery);
					const detailPreview = toV13DetailPreview(t.preview);
					return {
						...t,
						preview: detailPreview,
						projectName: 'Reports Portal',
						responsibility: t.summary,
						inputs: applyComponentPropDescriptions(t.name, tsContract.inputs.length ? tsContract.inputs : pinContract.inputs),
						outputs: applyComponentPropDescriptions(t.name, tsContract.outputs.length ? tsContract.outputs : pinContract.outputs),
						errors: pinContract.errors,
						states: pinContract.states,
						screenshots: { design: gallery, missingStates, recorded: detailPreview },
						gallery,
						missingStates
					};
				})
			);
			const compDataErrors = validateV13DetailData({ components: enrichedComps });
			if (compDataErrors.length > 0) {
				throw new Error(`ProjectComponentDetail data gate FAILED:\n${compDataErrors.slice(0, 10).join('\n')}`);
			}
			const byId = Object.fromEntries(enrichedComps.map((t) => [t.id, t]));
			p.bindings.populatedProps = { ...p.bindings.populatedProps, projectName: 'Reports Portal', part: enrichedComps[0] ?? p.bindings.populatedProps.part, __samplePartsById: byId };
		} else if (p.spec.page === 'ProjectFactoryDetail') {
			const { details } = buildV13FactoryDetails(ROOT, manifest);
			await materializeV13FactorySheetPreviews(ROOT, details, join(ROOT, 'packages/hub/static/part-previews/detail'));
			const factoryDataErrors = validateV13DetailData({ factories: details });
			if (factoryDataErrors.length > 0) {
				throw new Error(`ProjectFactoryDetail data gate FAILED:\n${factoryDataErrors.slice(0, 10).join('\n')}`);
			}
			const byId = Object.fromEntries(details.map((t) => [t.id, t]));
			p.bindings.populatedProps = { ...p.bindings.populatedProps, projectName: 'Reports Portal', part: details[0] ?? p.bindings.populatedProps.part, __samplePartsById: byId };
		} else if (p.spec.page === 'Projects' && Array.isArray(p.bindings.populatedProps.projects) && p.bindings.populatedProps.projects.length > 0) {
			const [first, ...rest] = p.bindings.populatedProps.projects;
			const projPreviews = [
				manifest['HubHomePage'] ?? manifest['Home'] ?? null,
				manifest['HubTasksPage'] ?? manifest['Tasks'] ?? null,
				manifest['HubProjectsPage'] ?? manifest['Projects'] ?? null,
				manifest['HubPlansPage'] ?? manifest['Plans'] ?? null
			].filter(Boolean);
			p.bindings.populatedProps = {
				...p.bindings.populatedProps,
				projects: [
					{
						...first,
						id: 'reports-portal',
						name: 'Reports Portal',
						sourceRepository: 'acme/reports-portal',
						repository: 'acme/reports-portal',
						collaborationCommit: '4f9c2a1e',
						commit: '4f9c2a1e',
						ownerId: 'sam-example',
						owner: 'sam-example',
						role: 'owner',
						...(projPreviews[0] ? { preview: projPreviews[0] } : {})
					},
					...rest.map((proj: any, idx: number) => ({
						...proj,
						...(projPreviews[(idx + 1) % Math.max(1, projPreviews.length)]
							? { preview: projPreviews[(idx + 1) % projPreviews.length] }
							: {})
					}))
				]
			};
		}
	}

	// Align shared sample world across Home, NeedsYouList/Answer, Tasks/TaskDetail, and Agents
	const needsListPage = resolvedPages.find((p) => p.spec.page === 'NeedsYouList' && p.ready);
	const needsAnswerPage = resolvedPages.find((p) => p.spec.page === 'NeedsYouAnswer' && p.ready);
	const tasksPage = resolvedPages.find((p) => p.spec.page === 'Tasks' && p.ready);
	const taskDetailPage = resolvedPages.find((p) => p.spec.page === 'TaskDetail' && p.ready);
	const agentsPage = resolvedPages.find((p) => p.spec.page === 'Agents' && p.ready);
	const homePage = resolvedPages.find((p) => p.spec.page === 'Home' && p.ready);

	const sharedAsks: any[] = Array.isArray(needsListPage?.bindings.populatedProps.asks)
		? needsListPage!.bindings.populatedProps.asks.map((a: any, idx: number) => ({
				...a,
				id: a.id ?? `ask-${idx + 1}`,
				itemId: a.itemId ?? a.id ?? `ask-${idx + 1}`,
				confirm:
					idx === 0
						? { kind: 'deploy', summary: 'Approve this release plan for preview deployment.' }
						: null,
				options:
					Array.isArray(a.options) && a.options.length >= 2
						? a.options
						: [
								{ index: 1, label: a.recommendedLabel ?? 'Approve the plan', effect: a.recommendedEffect ?? 'Proceed with the planned scope.', recommended: true },
								{ index: 2, label: 'Request changes', effect: 'Hold until changes are reviewed.', recommended: false }
							]
			}))
		: [];
	if (needsListPage && sharedAsks.length) {
		needsListPage.bindings.populatedProps.asks = sharedAsks;
	}
	if (needsAnswerPage && sharedAsks.length) {
		const asksById = Object.fromEntries(sharedAsks.map((a) => [String(a.itemId ?? a.id), a]));
		needsAnswerPage.bindings.populatedProps = {
			...needsAnswerPage.bindings.populatedProps,
			ask: sharedAsks[0],
			__sampleAsksById: asksById
		};
	}

	const rawTasks: any[] = Array.isArray(tasksPage?.bindings.populatedProps.tasks) ? [...tasksPage!.bindings.populatedProps.tasks] : [];
	if (rawTasks.length && !rawTasks.some((t) => String(t?.status ?? '').toLowerCase() === 'blocked')) {
		rawTasks.push({
			id: 'task-blocked-1',
			title: 'Unblock staging origin review',
			status: 'blocked',
			project: 'Reports Portal',
			assignedAgent: 'Sam Example',
			updatedAt: '2026-12-13T10:00:00.000Z'
		});
	}
	if (tasksPage && rawTasks.length) {
		tasksPage.bindings.populatedProps.tasks = rawTasks;
	}
	if (taskDetailPage && rawTasks.length) {
		const sampleWork = [
			'Checking route links, sign-in headers, and release checklist items.',
			'Gathering weekly delivery metrics and formatting summary highlights.',
			'Confirming staging origin override and preview cookie boundaries.'
		];
		const sampleNotes = [
			'Verified preview routing and sign-in checks; waiting on final release sign-off.',
			'Drafted summary metrics and attached updated screenshots for review.',
			'Staging origin override confirmed on preview host; ready to unblock once verified.'
		];
		const sampleStartedIso = [
			'2026-12-13T09:00:00.000Z',
			'2026-12-13T10:30:00.000Z',
			'2026-12-13T11:15:00.000Z'
		];
		const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
		const tasksById = Object.fromEntries(
			rawTasks.map((t, idx) => {
				const taskTitle = String(t.title ?? `Task ${idx + 1}`);
				const agentName = t.assignedAgent ?? t.agent ?? 'Sam Example';
				const rawStarted = String(t.startedAt ?? t.updatedAt ?? '');
				const startedIso = ISO_RE.test(rawStarted) ? rawStarted : sampleStartedIso[idx % sampleStartedIso.length];
				const workText =
					t.currentWork && t.currentWork !== taskTitle
						? String(t.currentWork)
						: sampleWork[idx % sampleWork.length];
				const noteText =
					(typeof t.latestNote === 'string' ? t.latestNote : t.latestNote?.text) ??
					sampleNotes[idx % sampleNotes.length];
				return [
					String(t.id),
					{
						title: taskTitle,
						currentWork: workText,
						agent: agentName,
						project: t.project ?? 'Reports Portal',
						status: t.status ?? 'open',
						startedAt: startedIso,
						latestNote: {
							text: noteText,
							author: agentName,
							time: startedIso
						}
					}
				];
			})
		);
		taskDetailPage.bindings.populatedProps = {
			...taskDetailPage.bindings.populatedProps,
			...Object.values(tasksById)[0],
			__sampleTasksById: tasksById
		};
	}

	if (homePage && homePage.bindings.populatedProps.overview && typeof homePage.bindings.populatedProps.overview === 'object') {
		const blockedCount = rawTasks.filter((t) => String(t?.status ?? '').toLowerCase() === 'blocked').length;
		const activeCount = rawTasks.filter((t) => String(t?.status ?? '').toLowerCase() !== 'blocked').length;
		const agentsCount = Array.isArray(agentsPage?.bindings.populatedProps.agents) ? agentsPage!.bindings.populatedProps.agents.length : 2;
		homePage.bindings.populatedProps.overview = {
			...homePage.bindings.populatedProps.overview,
			needsYouCount: sharedAsks.length || 2,
			blockedTasksCount: blockedCount || 1,
			activeTasksCount: activeCount || 2,
			activeAgentsCount: agentsCount
		};
		homePage.bindings.populatedProps.computers = [
			{ id: 'comp-1', hostId: 'comp-1', name: 'Studio Mac', online: true, status: 'online' },
			{ id: 'comp-2', hostId: 'comp-2', name: 'Build Mini', online: true, status: 'online' }
		];
		homePage.bindings.populatedProps.quota = [
			{ id: 'sub-claude', provider: 'Claude', limits: [{ label: 'Session', remainingPercent: 71 }] }
		];
	}
	console.log(
		`[v7] Explorer real catalog: ${realPageTiles.length} pages, ${realComponentTiles.length} components, ${realFactoryCatalog.factories.length} one-operation factories (${realFactoryCatalog.excluded.length} excluded from ${realFactoryCatalog.totalScanned} designs/factories)`
	);
	mkdirSync(previewDir, { recursive: true });

	const shellRel = copyByteForByteFromReceipt(shellReceipt);
	const shellImport = svelteImportFromReports(shellRel);

	// 1. previewMeta.ts (route metadata + data mode per route)
	const metaObj: Record<string, { page: string; label: string; ready: boolean; dataMode: string }> = {};
	for (const p of resolvedPages) {
		metaObj[p.spec.route] = {
			page: p.spec.page,
			label: p.spec.label,
			ready: p.ready,
			dataMode: p.dataMode
		};
	}
	writeFileSync(
		join(previewDir, 'previewMeta.ts'),
		`export const previewRouteMeta: Record<string, { page: string; label: string; ready: boolean; dataMode: 'live' | 'sample' | 'coming-soon' }> = ${JSON.stringify(metaObj, null, 2)};\n`,
		'utf8'
	);

	// 1b. +layout.server.ts (runtime Sample/Live switch without rebuild via HUB_PREVIEW_DATA_MODE)
	// Default is 'sample' until Chief of Staff explicitly approves D1 migrations + SyncHubTables on hkcgxz.
	// Setting Cloudflare Pages Preview env var HUB_PREVIEW_DATA_MODE=live enables live mode with ZERO rebuild.
	const layoutServerTs = `import type { LayoutServerLoad } from './$types';
import { resolvePreviewDataMode } from '$lib/preview/v13FirstRealPageRuntime';

export const load: LayoutServerLoad = ({ platform, url }) => {
	const env = (platform?.env ?? {}) as Record<string, string | undefined>;
	const forcedDataMode = resolvePreviewDataMode({
		envMode: env.HUB_PREVIEW_DATA_MODE,
		queryMode: url.searchParams.get('data'),
		hostname: url.hostname
	});
	return { forcedDataMode };
};
`;
	writeFileSync(join(previewDir, '+layout.server.ts'), layoutServerTs, 'utf8');

	// 2. +layout.svelte (v6 LoginPanel gate + persistent HubPagesShell + Sample data banner + SyncHubTables state + client-side nav)
	const layoutSvelte = `<script lang="ts">
	import { onMount, onDestroy, setContext, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import '$reports/lib/styles/app-theme-light.css';
	import { buildChiefChatPayload } from '$lib/preview/v12LiveContract';
	import { createLiveLists } from '$lib/preview/lists-live';
	import { createHomeLive } from '$lib/preview/home-live';
	import LiveTasks from '../../../../../output/HubTasksPage/HubTasksPage.svelte';
	import { taskScopes } from '$lib/preview/tasks-live/personalTasks';
	import { createChatLive } from '$lib/preview/chat-live';
	import { readFirstRealPageLive } from '$lib/preview/v13FirstRealPageRuntime';
	import { createLinkedReadsClient, describeLinkedReadState } from '$lib/preview/v13LinkedReadsAdapter';
	import { createLinkedReadsSession, type SessionReadOutcome } from '$lib/preview/v13LinkedSession';
	import HubPagesShell from ${JSON.stringify(shellImport)};
	${connectedFeedback ? `import FeedbackWidget from '../../components/projects-sessions/FeedbackWidget.svelte';
	import { linkedFeedback, type Feedback } from '../../components/projects-sessions/feedbackDelivery';` : ''}
	${shellModules?.chiefWidgetImport ? `import ChiefOfStaffWidget from ${JSON.stringify(shellModules.chiefWidgetImport)};` : ''}
	import LoginPanel from '../../components/accounts-access/login-panel/LoginPanel.svelte';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import { rewritePreviewHref } from '../../utils/previewHrefRewrite';
	import { previewRouteMeta } from './previewMeta';

	let { children, data }: { children: Snippet; data?: { forcedDataMode?: 'sample' | 'live' | null } } = $props();
	const { api, session } = browserContext();

	onMount(() => {
		document.documentElement.dataset.theme = 'light';
	});

	const logicalPath = $derived.by(() => {
		const raw = page.url.pathname.replace(/^\\/preview/, '') || '/home';
		return raw === '/' ? '/home' : raw;
	});

	const routeMeta = $derived.by(() => {
		if (previewRouteMeta[logicalPath]) return previewRouteMeta[logicalPath];
		if (logicalPath.startsWith('/needs-you/')) return previewRouteMeta['/needs-you/:itemId'];
		if (logicalPath.startsWith('/tasks/')) return previewRouteMeta['/tasks/:id'];
		const segs = logicalPath.split('/').filter(Boolean);
		if (segs[0] === 'projects' && segs[2] === 'parts') {
			if (segs[3] === 'pages') return previewRouteMeta[segs[4] ? '/projects/:id/parts/pages/:partId' : '/projects/:id/parts/pages'];
			if (segs[3] === 'components') return previewRouteMeta[segs[4] ? '/projects/:id/parts/components/:partId' : '/projects/:id/parts/components'];
			if (segs[3] === 'factories') return previewRouteMeta[segs[4] ? '/projects/:id/parts/factories/:partId' : '/projects/:id/parts/factories'];
			return previewRouteMeta['/projects/:id/parts'];
		}
		if (logicalPath.startsWith('/projects/')) return previewRouteMeta['/projects/:id'];
		return { page: 'Unknown', label: 'Preview', ready: false, dataMode: 'coming-soon' as const };
	});

	const forcedDataMode = $derived(data?.forcedDataMode ?? 'sample');
	const effectiveDataMode = $derived.by(() => {
		if (routeMeta.dataMode === 'coming-soon') return 'coming-soon' as const;
		if (forcedDataMode === 'sample') return 'sample' as const;
		return 'live' as const;
	});

	let forceSignIn = $state(false);

	// Begin linked wrapper
	const installed = ${JSON.stringify(LIVE2_INSTALLED)};
	const green = new Set<string>(${JSON.stringify(LIVE2_GREEN)});
	let disconnected = $state(false);
	let liveChat = $state<ReturnType<ReturnType<typeof createChatLive>['bindings']> | null>(null);
	let chatVersion = 0;
	let current: ReturnType<typeof openLinked> | null = null;
	let seenLinked = false;

	function allowed(name: string) {
		return installed && green.has(name) && forcedDataMode === 'live' &&
			!forceSignIn && !disconnected && !!session.actor?.id;
	}

	function closeChat() {
		chatVersion++;
		current?.chat.bindings().onDraftChange('');
		showChiefWidget = false;
		liveChat = null;
	}

	function openLinked(actor: string) {
		const client = createLinkedReadsClient(api, actor);
		// Preserve the actual open-asks coverage without issuing another read.
		let coverage: { linked: number; answered: number } | null = null;
		const home = createHomeLive({
			openAsks: async () => {
				const result = await client.openAsks();
				coverage = result.state === 'ready' ? { linked: result.linked, answered: result.answered } : null;
				return result;
			},
			tasksBoard: client.tasksBoard.bind(client),
			agents: client.agents.bind(client),
			reminders: client.reminders.bind(client)
		});
		// Only Needs you uses the legacy batch surface. Keep all other operations on their own adapters.
		const disabled = async () => ({ state: 'not-connected' as const });
		const answers = createLinkedReadsSession({
			openAsks: client.openAsks.bind(client), send: client.send.bind(client), close: client.close.bind(client),
			taskDetail: disabled, chiefMessages: disabled, reminders: disabled, agents: disabled, plans: disabled
		});
		const chat = createChatLive({
			send: client.send.bind(client),
			chiefMessages: async () => {
				const read = await client.chiefMessages();
				if (read.state !== 'ready') return read;
				if (!read.answered || read.answered !== read.linked || read.value.unreadable)
					return { state: 'no-answer' as const };
				return read;
			}
		}, closeChat);
		return {
			...taskScopes(client, () => client.personalTasks(), (status) => status === 'open' ? 'To do' : String(status).replaceAll('_', ' ').replace(/^./, c => c.toUpperCase())),
			actor, client, session: answers, lists: createLiveLists(client), home, coverage: () => coverage, chat
		};
	}

	function closeLinked() {
		const old = current;
		closeChat();
		current = null;
		shellNotice = null;
		old?.lists.forget();
		old?.home.close();
		old?.clearTasks();
		old?.session.signOut();
	}

	function linked() {
		const actor = session.actor!.id;
		if (current && current.actor !== actor) closeLinked();
		return current ??= openLinked(actor);
	}

	function getLinkedSession() {
		return allowed('NeedsYouAnswer') && current?.actor === session.actor?.id ? current?.session : null;
	}

	function unavailable(state: 'not-connected' | 'no-answer' = 'not-connected') {
		return { status: 'error' as const, value: null, staleNotice: null, error: describeLinkedReadState({ state })! };
	}

	function disconnect() {
		disconnected = true;
		closeLinked();
		shellNotice = 'Connection lost. Reload to reconnect.';
	}

	async function readPage(name: string, itemId?: string): Promise<SessionReadOutcome<Record<string, unknown>>> {
		if (!allowed(name)) return unavailable();
		if (!['Agents', 'Plans', 'Reminders', 'Home', 'NeedsYouList', 'NeedsYouAnswer'].includes(name)) return unavailable();
		const link = linked();
		const result = await projectPage(link, name, itemId);
		if (current !== link || link.actor !== session.actor?.id || !allowed(name)) return unavailable();
		if (result.status === 'ready') seenLinked = true;
		if (name === 'Home' && result.error?.state === 'no-answer') closeLinked();
		if (result.error?.state === 'none-linked' || result.error?.state === 'not-connected') {
			if (!seenLinked && result.error.state === 'none-linked') {
				closeLinked();
				return { ...result, value: null, status: 'error' as const, staleNotice: null };
			}
			disconnect();
			return unavailable();
		}
		return result;
	}

	async function projectPage(link: ReturnType<typeof openLinked>, name: string, itemId?: string):
		Promise<SessionReadOutcome<Record<string, unknown>>> {
		if (name === 'NeedsYouList' || name === 'NeedsYouAnswer') {
			const result = await readFirstRealPageLive({ pageName: name, itemId, linked: link.session });
			if (name !== 'NeedsYouList' || result.status !== 'ready' || !Array.isArray(result.value.asks)) return result;
			const now = Date.now();
			const asks = result.value.asks.map((ask: any) => {
				const minutes = Math.max(0, Math.floor((now - Date.parse(ask.since)) / 60000));
				const age = !Number.isFinite(minutes) ? 'Time unavailable' : minutes < 1 ? 'Just now' :
					minutes < 60 ? minutes + ' min ago' : minutes < 1440 ? Math.floor(minutes / 60) + ' h ago' : Math.floor(minutes / 1440) + ' d ago';
				const owner = String(ask.agentName ?? '').trim();
				const readable = owner && !/^agent[-_:]|^[a-f0-9-]{12,}$/i.test(owner) &&
					(owner !== ask.agentId || owner.includes(' '));
				return { ...ask, createdAt: age, agentName: readable ? owner : 'Team' };
			});
			return { ...result, value: { ...result.value, asks } };
		}
		if (name === 'Home') {
			const value = await link.home.refresh();
			// The adapter does not distinguish an unlink from incomplete counts.
			const coverage = link.coverage();
			if (!coverage || !value) return unavailable();
			if (!value.overview.syncedAt || Object.values(value.overview).includes(null)) {
				const failure = unavailable('no-answer');
				failure.error.message = 'Home totals are unavailable. Try again.';
				return failure;
			}
			return { status: 'ready', value, ...coverage, staleNotice: null, error: null };
		}
		const result = await (name === 'Agents' ? link.lists.agents() :
			name === 'Plans' ? link.lists.plans() : link.lists.reminders());
		if (result.state !== 'ready' && result.state !== 'partial') {
			return { status: 'error', value: null, staleNotice: null, error: describeLinkedReadState({ state: result.state })! };
		}
		const { props, linked, answered, partial, total } = result.data;
		const rows = Object.values(props)[0];
		if (partial || !answered || linked !== answered || !Number.isSafeInteger(total) ||
			!Array.isArray(rows) || total < rows.length || (total > 0 && !rows.length))
			return unavailable('no-answer');
		return { status: 'ready', value: props, linked, answered, staleNotice: null, error: null };
	}

	async function toggleChief() {
		if (showChiefWidget) return closeChat();
		if (forcedDataMode === 'sample') { showChiefWidget = true; return; }
		if (!allowed('ChiefOfStaffWidget')) { shellNotice = 'Chat is not connected yet.'; return; }
		const link = linked();
		const version = ++chatVersion;
		const active = () => current === link && link.actor === session.actor?.id &&
			version === chatVersion && allowed('ChiefOfStaffWidget');
		const state = await link.chat.read();
		if (!active()) return;
		if (state === 'none-linked' || state === 'not-connected') return disconnect();
		if (state !== 'ready') { shellNotice = 'Could not load chat. Try again.'; return; }
		seenLinked = true;
		const bindings = link.chat.bindings();
		liveChat = {
			...bindings,
			close: () => { if (active()) closeChat(); },
			onDraftChange: (text: string) => {
				if (!active() || !liveChat) return;
				bindings.onDraftChange(text);
				liveChat.draft = text;
			},
			sendChiefMessage: async () => {
				if (!active()) return false;
				const sent = await bindings.sendChiefMessage();
				if (active() && liveChat) {
					liveChat.draft = link.chat.bindings().draft;
					shellNotice = sent ? 'Sent.' : 'Delivery not confirmed. Check messages before sending again.';
				}
				return sent;
			}
		};
		showChiefWidget = true;
	}
	// End linked wrapper

	onDestroy(closeLinked);
	$effect(() => {
		const actor = session.actor?.id;
		if (forceSignIn || !actor || forcedDataMode !== 'live' || (current && current.actor !== actor)) closeLinked();
	});

	setContext('v7-hub-sync', {
		get state() {
			return 'synced';
		},
		get error() {
			return null;
		},
		get syncedAt() {
			return null;
		},
		get forcedDataMode() {
			return forcedDataMode;
		},
		setNotice: (msg: string | null) => {
			shellNotice = msg;
		},
		openChiefChat: () => { if (!showChiefWidget) void toggleChief(); },
		requireSignIn: () => {
			forceSignIn = true;
		},
		syncNow: async () => {},
		retry: async () => {},
		getLinkedSession, readPage,
		signOut: () => {
			closeLinked();
			forceSignIn = true;
			return session.signOut();
		}
	});

	function previewHref(raw: string) {
		const href = rewritePreviewHref(raw, '/preview');
		if (!href.startsWith('/preview/') || page.url.searchParams.get('data') !== forcedDataMode) return href;
		const target = new URL(href, page.url);
		if (target.searchParams.has('data')) return href;
		target.searchParams.set('data', forcedDataMode);
		return target.pathname + target.search + target.hash;
	}

	function handleNavClick(event: MouseEvent): void {
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
		const anchor = (event.target as Element | null)?.closest?.('a[href]');
		const href = anchor?.getAttribute('href');
		if (!href) return;
		const rewritten = previewHref(href);
		if (rewritten === href) return;
		anchor?.setAttribute('href', rewritten);
		event.preventDefault();
		void goto(rewritten);
	}

	let activeScope = $state<'work' | 'personal'>('work');
	let showMoreMenu = $state(false);
	let showAccountMenu = $state(false);
	let showChiefWidget = $state(false);
	let chiefDraft = $state('');
	let chiefMessages = $state<Array<{ id: string; role: 'assistant' | 'user'; author: string; text: string; time: string; createdAt: string; deliveryState: string }>>([
		{
			id: 'msg-welcome',
			role: 'assistant',
			author: 'Chief of Staff',
			text: 'Ready to help review tasks, plans, and preview status.',
			time: '2026-12-13T09:00:00.000Z',
			createdAt: '2026-12-13T09:00:00.000Z',
			deliveryState: 'delivered'
		}
	]);
	let shellNotice = $state<string | null>(null);
	let shellHost = $state<HTMLElement | null>(null);

	${connectedFeedback ? `async function sendFeedback(input: Feedback) {
		if (forceSignIn || forcedDataMode !== 'live' || !session.actor) throw new Error('Unavailable');
		const connection = linked();
		if (connection.actor !== session.actor.id) throw new Error('Unavailable');
		await linkedFeedback(connection.client, import.meta.env.VITE_HUB_FEEDBACK_HOST ?? '')(input);
	}` : ''}

	async function handleChiefSend(payload?: unknown): Promise<{ id?: string; status?: string; ok: boolean; sent: boolean }> {
		if (forcedDataMode !== 'sample') return { ok: false, sent: false };
		const rawText =
			typeof payload === 'string'
				? payload
				: payload && typeof payload === 'object'
					? String((payload as any).text ?? (payload as any).message ?? (payload as any).body ?? chiefDraft ?? '')
					: chiefDraft;
		const text = rawText.trim();
		if (!text) return { ok: false, sent: false };
		chiefDraft = '';
		const nowIso = new Date().toISOString();
		const chatPayload = buildChiefChatPayload(text);
		if (!chatPayload) return { ok: false, sent: false };
		const userMsgId = chatPayload.id;
		if (effectiveDataMode === 'sample') {
			chiefMessages = [
				...chiefMessages,
				{ id: userMsgId, role: 'user', author: session.actor?.name || 'You', text, time: nowIso, createdAt: nowIso, deliveryState: 'sent' },
				{ id: 'a-' + (Date.now() + 1), role: 'assistant', author: 'Chief of Staff', text: 'Sample mode: nothing sent.', time: nowIso, createdAt: nowIso, deliveryState: 'delivered' }
			];
			shellNotice = 'Sample mode: nothing was sent.';
			return { id: userMsgId, status: 'queued', ok: true, sent: false };
		}
		return { ok: false, sent: false };
	}

	$effect(() => {
		if (forcedDataMode === 'live' && (logicalPath !== '/tasks' || !session.actor || forceSignIn)) {
			current?.clearTasks();
			activeScope = 'work';
		}
	});

	function setScope(next: 'work' | 'personal'): void {
		if (forcedDataMode === 'live') {
			if (logicalPath !== '/tasks' || !session.actor || !allowed('Tasks') || next === activeScope) return;
			current?.clearTasks();
		}
		activeScope = next;
		showMoreMenu = false;
	}

	function toggleMoreMenu(): void {
		// HubPagesShell owns its built-in phone More menu; only close our Account popover so at most one menu is open.
		showAccountMenu = false;
	}

	function toggleAccountMenu(): void {
		showAccountMenu = !showAccountMenu;
	}

	const MORE_ROUTES = ['/projects', '/scheduled', '/plans', '/settings', '/vault'];
	const isMoreRoute = $derived(
		MORE_ROUTES.some((r) => logicalPath === r || logicalPath.startsWith(r + '/'))
	);
	const shellPathname = $derived.by(() => {
		if (logicalPath.startsWith('/projects/')) return '/projects';
		if (logicalPath.startsWith('/tasks/')) return '/tasks';
		if (logicalPath.startsWith('/needs-you/')) return '/needs-you';
		return logicalPath;
	});

	function rewritePreviewLinks(root: ParentNode): void {
		for (const node of root.querySelectorAll('a[href]')) {
			const raw = node.getAttribute('href');
			if (!raw) continue;
			const next = previewHref(raw);
			if (next !== raw) node.setAttribute('href', next);
		}
	}

	$effect(() => {
		if (!shellHost) return;
		rewritePreviewLinks(shellHost);
		const observer = new MutationObserver(() => {
			if (shellHost) rewritePreviewLinks(shellHost);
		});
		observer.observe(shellHost, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ['href']
		});
		${
			shellModules?.chiefWidgetImport
				? '// ChiefOfStaffWidget is mounted; keep #chief-btn enabled'
				: `const nodes = shellHost.querySelectorAll('[data-action="chiefOfStaff"]');
		for (const node of nodes) {
			if (node instanceof HTMLButtonElement) {
				node.disabled = true;
				node.title = 'Chief of Staff chat is not available in preview';
				node.setAttribute('aria-disabled', 'true');
			}
		}`
		}
		const moreBtn = shellHost.querySelector('#nav-more, nav.tabbar button[data-action="morePhone"]');
		if (moreBtn instanceof HTMLElement) {
			moreBtn.classList.toggle('is-more-active', isMoreRoute);
			if (isMoreRoute) moreBtn.setAttribute('aria-current', 'page');
			else moreBtn.removeAttribute('aria-current');
		}
		return () => observer.disconnect();
	});
</script>

<svelte:head>
	<title>Harness Hub · Preview</title>
</svelte:head>

{#if forceSignIn || !session.actor}
	<main class="v7-auth" aria-labelledby="preview-title">
		<div class="v7-welcome">
			<img src="/favicon.svg" alt="" width="60" height="60" />
			<h1 id="preview-title">Sign in to Harness</h1>
			<p class="v7-welcome-desc">Open your projects, tasks and reminders.</p>
			{#if session.status || session.error}
				<LoginPanel compact />
			{:else}
				<p role="status" class="v7-welcome-desc">Checking sign-in…</p>
			{/if}
		</div>
	</main>
{:else}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="v7-shell-root" bind:this={shellHost} data-v7-shell="persistent" data-theme="light" onclickcapture={handleNavClick}>
		{#if showAccountMenu}
			<div class="v7-popover" role="dialog" aria-label="Account" data-v7-account-menu="true">
				<p><strong>{session.actor.name || 'Signed in'}</strong></p>
				{#if session.actor.email}<p class="v7-popover-sub">{session.actor.email}</p>{/if}
				<a href="/settings" onclick={() => { showAccountMenu = false; }}>Settings</a>
			</div>
		{/if}
		<HubPagesShell
			pathname={shellPathname}
			accountIdentityNameAvatar={Array.from((session.actor.name || session.actor.email || '').trim())[0]?.toLocaleUpperCase() || 'A'}
			activeScopeWorkPersonal={forcedDataMode === 'live' && logicalPath !== '/tasks' ? 'work' : activeScope}
			account={toggleAccountMenu}
			chiefOfStaff={${shellModules?.chiefWidgetImport ? 'toggleChief' : '() => {}'}}
			morePhone={toggleMoreMenu}
			personalScope={() => setScope('personal')}
			workScope={() => setScope('work')}
		>
			${connectedFeedback ? `{#snippet feedbackAction()}
				{#key session.actor.id + ':' + forcedDataMode + ':' + page.url.pathname + ':' + activeScope}
					<FeedbackWidget send={sendFeedback} sample={forcedDataMode !== 'live'} />
				{/key}
			{/snippet}` : ''}
			<div class="v7-page-frame">
				{#if shellNotice || (forcedDataMode === 'sample' && effectiveDataMode === 'sample')}
					<div class="v7-notice-bar">
						{#if shellNotice}
							<div class="v7-action-toast" role="status" data-v7-shell-toast="true">
								<span>{shellNotice}</span>
								<button type="button" onclick={() => { shellNotice = null; }}>Dismiss</button>
							</div>
						{/if}
						{#if forcedDataMode === 'sample' && effectiveDataMode === 'sample'}
							<span class="v7-sample-pill" role="status" data-sample-banner="true">
								Sample data
							</span>
						{/if}
					</div>
				{/if}
				{#key session.actor.id + ':' + forcedDataMode + (logicalPath.startsWith('/projects') ? logicalPath : '')}
					{#if disconnected}
						<p role="status">Reload to reconnect.</p>
					{:else if logicalPath === '/tasks' && allowed('Tasks')}
						{#key activeScope}
							<LiveTasks live={linked().taskSession(activeScope)} questionId={activeScope === 'work' ? page.url.searchParams.get('question') : null} />
						{/key}
					{:else}
						{@render children()}
					{/if}
				{/key}
			</div>
		</HubPagesShell>

		${shellModules?.chiefWidgetImport ? '{#if showChiefWidget && forcedDataMode === "live" && liveChat && current?.actor === session.actor.id}<div class="v7-chief-drawer" data-v7-chief-drawer="true"><ChiefOfStaffWidget {...liveChat} /></div>{:else if showChiefWidget && forcedDataMode === "sample"}<div class="v7-chief-drawer" data-v7-chief-drawer="true"><ChiefOfStaffWidget computers={[{ id: "comp-1", name: "Example Mac", online: true, status: "online" }]} draft={chiefDraft} messages={chiefMessages} close={() => { showChiefWidget = false; }} onDraftChange={(v?: string) => { if (typeof v === "string") chiefDraft = v; }} sendChiefMessage={handleChiefSend} /></div>{/if}' : ''}
	</div>
{/if}

<style>

	:global(.ex-gallery-lightbox .zoom) {display:flex;flex-direction:column;min-width:0;overflow:hidden;}
	:global(.ex-gallery-lightbox .zoom .zoom-bar) {flex:none;}
	:global(.ex-gallery-lightbox .zoom .zoom-bar button[aria-pressed="true"]) {
		color:var(--hx-color-text-dialog);background:var(--hx-color-primary-soft);border-color:var(--hx-color-primary-line);
	}
	:global(.ex-gallery-lightbox .zoom .stage) {flex:1;min-height:0;min-width:0;}
	:global(.ex-gallery-lightbox .zoom .stage:not(.zoomed)) {
		display:grid;place-items:center;grid-template:minmax(0,1fr)/minmax(0,1fr);
	}
	:global(.ex-gallery-lightbox .zoom .stage:not(.zoomed) img) {
		width:auto;height:auto;max-width:100%;max-height:100%;object-fit:contain;
	}
	:global(.ex-gallery-lightbox .zoom .stage.zoomed img){display:block;margin-inline:auto;}
	:global(.ex-gallery-lightbox .ex-gallery-lightbox-meta) {overflow-wrap:anywhere;}
	.v7-notice-bar {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: 10px;
		margin-bottom: 10px;
	}
	.v7-action-toast {
		flex: 1 1 260px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 16px;
		background: #eef2ff;
		color: #1e3a8a;
		border: 1px solid #c7d2fe;
		border-radius: 10px;
		font-size: 13px;
	}
	.v7-action-toast button {
		border: 1px solid #93c5fd;
		border-radius: 6px;
		background: #fff;
		color: #1e3a8a;
		padding: 2px 8px;
		cursor: pointer;
	}
	.v7-popover {
		position: fixed;
		right: 16px;
		top: 64px;
		z-index: 50;
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 180px;
		padding: 12px 14px;
		background: #fff;
		border: 1px solid #d5d0c0;
		border-radius: 12px;
		box-shadow: 0 8px 24px rgba(13, 26, 38, 0.14);
	}
	.v7-popover a {
		color: #0d1a26;
		text-decoration: none;
		font-weight: 600;
		padding: 4px 0;
	}
	.v7-popover-sub {
		margin: 0;
		font-size: 12px;
		color: #5a6674;
	}
	:global(html), :global(body) {
		height: 100%;
		min-height: 100%;
		margin: 0;
		padding: 0;
		background: #f2efe3;
	}
	.v7-auth {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		box-sizing: border-box;
		padding: 24px;
		background: #f2efe3;
	}
	.v7-welcome {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 12px;
		width: min(100%, 360px);
		padding: 32px 28px;
		border-radius: 16px;
		background: #fafcfe;
		border: 1px solid #d5d0c0;
		box-shadow: 0 8px 24px rgba(13, 26, 38, 0.06);
	}
	.v7-welcome h1 {
		margin: 4px 0 0;
		font-size: 24px;
		font-weight: 700;
		color: #0d1a26;
	}
	.v7-welcome-desc {
		margin: 0 0 8px;
		font-size: 14px;
		color: #5a6674;
	}
	.v7-shell-root {
		width: 100%;
		min-height: 100vh;
		height: 100%;
		display: flex;
		flex-direction: column;
		background: #f2efe3;
	}
	.v7-page-frame {
		position: relative;
		width: 100%;
		padding-bottom: 88px;
		box-sizing: border-box;
	}
	@media (max-width: 640px) {
		.v7-page-frame {
			padding-bottom: var(--hx-space-12);
		}
	}
	.v7-sample-pill {
		flex: 0 0 auto;
		display: inline-flex;
		align-items: center;
		background: #fef3c7;
		color: #78350f;
		border: 1px solid #f59e0b;
		border-radius: 999px;
		padding: 3px 10px;
		font: 600 12px/1.2 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
		white-space: nowrap;
	}
	:global(nav.tabbar button.is-more-active) {
		background: #f6e7b4 !important;
		color: #6b4a00 !important;
		border: 1px solid #e2c262 !important;
		border-radius: 10px;
		font-weight: 600;
	}
	.v7-chief-drawer {
		position: fixed;
		right: 16px;
		bottom: 72px;
		z-index: 60;
		width: min(420px, calc(100vw - 32px));
		max-height: min(640px, calc(100dvh - 100px));
		overflow: auto;
		border-radius: 16px;
		box-shadow: 0 12px 32px rgba(13, 26, 38, 0.2);
	}
</style>
`;
	writeFileSync(join(previewDir, '+layout.svelte'), layoutSvelte, 'utf8');

	// 3. /preview/+page.svelte (lands on first ready page or Coming soon)
	const firstReady = resolvedPages.find((p) => p.ready && !p.spec.slug.includes('['));
	const indexSvelte = `<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	onMount(() => {
		${firstReady ? `void goto('/preview/${firstReady.spec.slug}', { replaceState: true });` : ''}
	});
</script>
<section data-coming-soon="true" style="padding:32px 0">
	<h1>Harness Hub Preview</h1>
	<p style="color:#5a6674;margin-top:8px">${firstReady ? `Opening ${firstReady.spec.label}...` : 'No verified pages are ready yet.'}</p>
</section>
`;
	writeFileSync(join(previewDir, '+page.svelte'), indexSvelte, 'utf8');

	// 4. One SvelteKit route per page derived from plan bindings
	for (const p of resolvedPages) {
		const routeDir = join(previewDir, p.spec.svelteDir);
		mkdirSync(routeDir, { recursive: true });
		if (p.spec.page === 'NeedsYouList' || p.spec.page === 'NeedsYouAnswer') {
			writeFileSync(join(routeDir, '+page.ts'), `import { redirect } from '@sveltejs/kit';
export function load({ params, url }: { params: Record<string, string>; url: URL }) {
	const search = new URLSearchParams({ column: 'needs-you' });
	if (params.itemId) search.set('question', params.itemId);
	const mode = url.searchParams.get('data');
	if (mode === 'sample' || mode === 'live') search.set('data', mode);
	redirect(307, '/preview/tasks?' + search.toString());
}
`);
			writeFileSync(join(routeDir, '+page.svelte'), '<p>Opening Tasks…</p>');
			continue;
		}
		if (!p.ready || !p.entryImport) {
			if (p.spec.page === 'Home') {
				const readyLinks = resolvedPages
					.filter((r) => r.ready && !r.spec.slug.includes('['))
					.sort((a, b) => (a.spec.page === 'NeedsYouAnswer' ? -1 : b.spec.page === 'NeedsYouAnswer' ? 1 : 0));
				const tilesHtml = readyLinks
					.map(
						(r) =>
							`<li class="v7-home-tile"><a href="/preview${r.spec.route}"><span class="v7-home-tile-title">${r.spec.label}</span><span class="v7-home-tile-cta">Open &rarr;</span></a></li>`
					)
					.join('\n\t\t');
				writeFileSync(
					join(routeDir, '+page.svelte'),
					`<section data-coming-soon="true" class="v7-home-index">
	<h1>Home</h1>
	<p>Coming soon</p>
	<ul class="v7-home-tiles">
		${tilesHtml}
	</ul>
</section>
<style>
	.v7-home-index { padding: 24px 0; color: #0d1a26; }
	.v7-home-index h1 { margin: 0; font-size: 32px; }
	.v7-home-index p { margin: 8px 0 20px; color: #5a6674; font-size: 15px; }
	.v7-home-tiles { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 14px; }
	.v7-home-tile a { display: flex; flex-direction: column; justify-content: space-between; gap: 16px; padding: 18px; border: 1px solid #cfd6e0; border-radius: 14px; background: #fafcfe; color: #0d1a26; text-decoration: none; min-height: 96px; box-sizing: border-box; }
	.v7-home-tile a:hover { border-color: #755200; }
	.v7-home-tile-title { font-weight: 700; font-size: 17px; }
	.v7-home-tile-cta { font-weight: 600; font-size: 13px; color: #6b4a00; }
</style>
`,
					'utf8'
				);
				continue;
			}
			const reason = p.bindings.uiLocalFields.length > 0
				? `Excluded from v7: main content bound to ui-local (${p.bindings.uiLocalFields.join(', ')}).`
				: 'Coming soon';
			writeFileSync(
				join(routeDir, '+page.svelte'),
				`<section data-coming-soon="true" style="padding:24px 0">
	<h1 style="margin:0;font-size:32px;color:#0d1a26">${p.spec.label}</h1>
	<p style="color:#5a6674;margin-top:10px;font-size:16px">${reason}</p>
</section>
`,
				'utf8'
			);
			continue;
		}

		// Classify actions from plan bindings: routes, filters, local toggles, operations, and disabled-with-reason
		const actionPlan = buildV7PageActionPlan(p.bindings.actionBindings);
		const disabledButtonLabels: Record<string, string> = {};
		const isLegacyAgents = p.spec.page === 'Agents' && p.receipt?.codeSha256?.startsWith('84ac5901f9');
		const isLegacyScheduled = p.spec.page === 'Scheduled' && p.receipt?.codeSha256?.startsWith('6f59b45ab0');
		const isLegacyPlans = p.spec.page === 'Plans' && p.receipt?.codeSha256?.startsWith('ca8afa6957');
		const isLegacyVault = p.spec.page === 'Vault' && p.receipt?.codeSha256?.startsWith('98f1700619');
		if (isLegacyAgents || isLegacyScheduled) {
			disabledButtonLabels['open chat'] = 'Agent chat is not available in preview';
		}
		if (isLegacyVault) {
			disabledButtonLabels['review'] = 'Vault review is not available in preview';
			disabledButtonLabels['history'] = 'Vault history is not available in preview';
		}
		if (isLegacyPlans) {
			disabledButtonLabels['open steps'] = 'Plan steps view is not available in preview yet';
			actionPlan.localToggles = actionPlan.localToggles.filter((a) => a.prop !== 'toggleSteps');
			actionPlan.disabled.push({ prop: 'toggleSteps', reason: 'Plan steps view is not available in preview yet' });
		}
		const signOutOps = actionPlan.operations.filter((o) => o.factory === 'SignOut' || o.prop === 'signOut');
		actionPlan.operations = actionPlan.operations.filter((o) => !signOutOps.includes(o));
		const disabledReasons = Object.fromEntries(actionPlan.disabled.map((d) => [d.prop, d.reason]));
		const isProjectRoute = p.spec.route.startsWith('/projects/:id');
		const isTaskRoute = p.spec.route.startsWith('/tasks/:id');
		const isTasksListRoute = p.spec.page === 'Tasks';
		const hasPartIdParam = p.spec.route.includes(':partId');
		const hasItemIdParam = p.spec.route.includes(':itemId');
		const extraSampleCatalog =
			p.spec.page === 'NeedsYouAnswer'
				? `const SAMPLE_ITEMS_BY_ID: Record<string, any> = ${JSON.stringify(p.bindings.populatedProps.__sampleAsksById ?? {})};`
				: p.spec.page === 'TaskDetail'
					? `const SAMPLE_ITEMS_BY_ID: Record<string, any> = ${JSON.stringify(p.bindings.populatedProps.__sampleTasksById ?? {})};`
					: ['ProjectPageDetail', 'ProjectComponentDetail', 'ProjectFactoryDetail'].includes(p.spec.page)
						? `const SAMPLE_ITEMS_BY_ID: Record<string, any> = ${JSON.stringify(p.bindings.populatedProps.__samplePartsById ?? {})};`
						: 'const SAMPLE_ITEMS_BY_ID: Record<string, any> = {};';

		const pageSvelte = `<script lang="ts">
	import { getContext, onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { formatUnreadableAsksMessage } from '$lib/preview/v12LiveContract';
	import { applyLiveRecoverySnapshot, createLiveReadRecovery, type LiveRecoveryController } from '$lib/preview/v13LiveRecovery';
	import { issueConfirmToken, revokeConfirmToken, shouldShowConfirmTypedNotice, submitFirstRealPageAnswer, type ConfirmApprovalToken, type PendingAnswerState } from '$lib/preview/v13FirstRealPageRuntime';
	import { LIVE_REFRESH_INTERVAL_MS, type SessionReadOutcome } from '$lib/preview/v13LinkedSession';
	import GeneratedPage from ${JSON.stringify(p.entryImport)};
    import CodeLine from '$reports/components/shared-primitives/CodeLine.svelte';
    import { readProjects } from '$lib/preview/github-explorer/readProjects';
	${shellModules?.stateFrameImport ? `import HubPageStateFrame from ${JSON.stringify(shellModules.stateFrameImport)};` : ''}
	${shellModules?.inlineNoticeImport ? `import InlineNotice from ${JSON.stringify(shellModules.inlineNoticeImport)};` : ''}

	const PAGE_NAME = ${JSON.stringify(p.spec.page)};
	const SAMPLE_PROPS = ${JSON.stringify(p.bindings.populatedProps)};
	${extraSampleCatalog}
	const DATA_MODE = ${JSON.stringify(p.dataMode)};
	const DISABLED_ACTIONS: Record<string, string> = ${JSON.stringify(disabledReasons)};
	const DISABLED_BUTTON_LABELS: Record<string, string> = ${JSON.stringify(disabledButtonLabels)};

	const hubSync = getContext<{ state: string; error: string | null; syncedAt: number | null; forcedDataMode: string | null; setNotice?: (msg: string | null) => void; openChiefChat?: () => void; requireSignIn?: () => void; syncNow?: () => Promise<void>; retry: () => Promise<void>; getLinkedSession?: () => any; readPage: (name: string, id?: string) => Promise<SessionReadOutcome<Record<string, any>>>; signOut?: () => Promise<void> } | undefined>('v7-hub-sync');
	const effectiveMode = $derived(hubSync?.forcedDataMode === 'live' ? 'live' : 'sample');
	const isSampleInLive = $derived(false);

	let loading = $state(false);
	let pendingAnswer: PendingAnswerState = { key: '', id: null };
	let selectedOptionIndex: number | null = null;
	let confirmToken: ConfirmApprovalToken | null = null;
	let isOnline = $state(typeof navigator !== 'undefined' ? navigator.onLine : true);
	let loadError = $state<string | null>(null);
	let staleNotice = $state<string | null>(null);
	const frameStatus = $derived(loading ? 'loading' : !isOnline ? 'offline' : loadError ? 'error' : 'ready');
	let notSynced = $state(false);
	let notConnectedMessage = $state<string | null>(null);
	const IS_PROJECT_ROUTE = PAGE_NAME === 'Projects' || PAGE_NAME.startsWith('Project');
	let baseProps = $state<Record<string, any> | null>(null);
	let liveProps = $state<Record<string, any> | null>(null);
	let expandedKey = $state<string | null>(null);
	let hostEl = $state<HTMLElement | null>(null);

	function handleHostClick(event: MouseEvent): void {
		if (effectiveMode === 'live') return;
		const btn = (event.target as Element | null)?.closest?.('button');
		if (!btn || (btn as HTMLButtonElement).disabled) return;
		const label = (btn.textContent ?? '').trim().toLowerCase();
		if (label.includes('open chat') && (PAGE_NAME === 'Agents' || PAGE_NAME === 'TaskDetail' || PAGE_NAME === 'Scheduled')) {
			hubSync?.openChiefChat?.();
		}
	}

	function notify(msg: string | null): void {
		hubSync?.setNotice?.(msg);
	}

	let liveRecovery: LiveRecoveryController | null = null;
	async function loadLive(): Promise<SessionReadOutcome<Record<string, any>>> {
		const urlStatus = page.url.searchParams.get('status')?.trim().toLowerCase() || '';
		if (hubSync?.forcedDataMode === 'live' && IS_PROJECT_ROUTE) return readProjects(page.url.pathname);
        if (hubSync?.forcedDataMode === 'live') return hubSync.readPage(PAGE_NAME, page.params.itemId);
		{
			const sample: Record<string, any> = structuredClone(SAMPLE_PROPS);
			const activeProjectId = page.params.id && page.params.id !== ':id' ? page.params.id : 'reports-portal';
			const activeProjectName = activeProjectId === 'reports-portal' ? 'Reports Portal' : activeProjectId;
			if ('projectName' in sample || activeProjectId === 'reports-portal') {
				sample.projectName = activeProjectName;
			}
			if (sample.project && typeof sample.project === 'object') {
				sample.project = {
					...sample.project,
					id: activeProjectId,
					name: activeProjectId === 'reports-portal' ? 'Reports Portal' : sample.project.name,
					sourceRepository: activeProjectId === 'reports-portal' ? 'acme/reports-portal' : sample.project.sourceRepository,
					collaborationCommit: activeProjectId === 'reports-portal' ? '4f9c2a1e' : sample.project.collaborationCommit,
					ownerId: activeProjectId === 'reports-portal' ? 'sam-example' : sample.project.ownerId,
					role: activeProjectId === 'reports-portal' ? 'owner' : sample.project.role
				};
			}
			if (sample.overview && typeof sample.overview === 'object' && 'projectId' in sample.overview) {
				sample.overview = { ...sample.overview, projectId: activeProjectId, projectName: activeProjectName };
			}
			if (Array.isArray(sample.tasks) && !sample.tasks.some((t: any) => String(t?.status ?? '').toLowerCase() === 'blocked')) {
				sample.tasks = [
					...sample.tasks,
					{
						id: 'task-blocked-1',
						title: 'Unblock staging origin review',
						status: 'blocked',
						project: 'Reports Portal',
						assignedAgent: 'Sam Example',
						updatedAt: '2026-12-13T10:00:00.000Z'
					}
				];
			}
			if (urlStatus && Array.isArray(sample.tasks)) {
				sample.tasks = sample.tasks.filter((t: any) => String(t?.status ?? '').toLowerCase() === urlStatus);
			}
			// Dynamic detail lookups from the shared sample world
			if (page.params.itemId && Object.keys(SAMPLE_ITEMS_BY_ID).length > 0) {
				const found = SAMPLE_ITEMS_BY_ID[page.params.itemId] ?? Object.values(SAMPLE_ITEMS_BY_ID)[0];
				if (found) sample.ask = found;
			}
			if (page.params.id && Object.keys(SAMPLE_ITEMS_BY_ID).length > 0 && !page.params.partId) {
				const found = SAMPLE_ITEMS_BY_ID[page.params.id] ?? Object.values(SAMPLE_ITEMS_BY_ID)[0];
				if (found) Object.assign(sample, found);
			}
			if (page.params.partId && Object.keys(SAMPLE_ITEMS_BY_ID).length > 0) {
				const found = SAMPLE_ITEMS_BY_ID[page.params.partId] ?? Object.values(SAMPLE_ITEMS_BY_ID)[0];
				if (found) sample.part = found;
			}
			baseProps = sample;
			liveProps = sample;
			notSynced = false;
			loadError = null;
			loading = false;
			return { status: 'ready', value: sample, linked: 0, answered: 0, staleNotice: null, error: null };
		}
	}

	function handleRetry(): void {
		if (liveRecovery && effectiveMode === 'live') {
			void liveRecovery.retryNow();
			return;
		}
		void loadLive();
	}

	function markUnwiredControls(): void {
		if (!hostEl) return;
		const disableBtn = (node: HTMLButtonElement, reason: string, showInline = false) => {
			node.disabled = true;
			node.title = reason;
			node.setAttribute('aria-disabled', 'true');
			node.setAttribute('data-disabled-reason', reason);
			if (showInline && !node.dataset.v7ReasonAttached) {
				node.dataset.v7ReasonAttached = 'true';
				const note = document.createElement('small');
				note.className = 'v7-disabled-reason';
				note.textContent = reason;
				note.style.cssText = 'display:inline-block;margin-left:8px;font-size:12px;color:#6b7280;font-weight:400;';
				node.insertAdjacentElement('afterend', note);
			}
		};
		for (const [action, reason] of Object.entries(DISABLED_ACTIONS)) {
			const nodes = hostEl.querySelectorAll(\`[data-action="\${action}"]\`);
			for (const node of nodes) {
				if (node instanceof HTMLButtonElement) disableBtn(node, reason);
			}
		}
		for (const node of hostEl.querySelectorAll('button')) {
			if (!(node instanceof HTMLButtonElement)) continue;
			if (node.disabled && !node.title && !node.getAttribute('aria-label') && !node.getAttribute('aria-describedby')) {
				if (node.id === 'pg-submit-answer' || (node.textContent ?? '').trim().toLowerCase().includes('submit answer')) {
					node.title = 'Select an option to submit your answer';
				}
			}
			const label = (node.textContent ?? '').trim().toLowerCase();
			if (effectiveMode === 'live' && PAGE_NAME === 'Agents' && label.includes('open chat')) {
				disableBtn(node, 'Agent chat is not connected here.');
				continue;
			}
			const reason = DISABLED_BUTTON_LABELS[label];
			if (reason) disableBtn(node, reason);
			if (effectiveMode === 'live') {
				if (label.includes('open chat') && (PAGE_NAME === 'Agents' || PAGE_NAME === 'Scheduled' || PAGE_NAME === 'TaskDetail')) {
					disableBtn(node, 'Direct agent chat is not connected in live mode yet', true);
				}
				if (PAGE_NAME === 'TaskDetail' && /^(pause|resume|cancel|retry|stop)\b/.test(label)) {
					disableBtn(node, 'Task controls are not connected in live mode yet', true);
				}
			}
			if (isSampleInLive && !label.includes('sign out') && !node.hasAttribute('aria-pressed')) {
				disableBtn(node, 'Sample data, not connected yet');
			}
		}
	}

	function applyLocalFilter(filterKey: string, filterValue: string, _label: string): void {
		if (!baseProps) return;
		const next: Record<string, any> = { ...baseProps };
		for (const [k, v] of Object.entries(baseProps)) {
			if (!Array.isArray(v)) continue;
			if (filterValue === 'all') {
				next[k] = v;
			} else if (filterKey === 'source') {
				next[k] = v.filter((row: any) => String(row?.source ?? '').toLowerCase() === filterValue);
			} else if (filterKey === 'status') {
				next[k] = v.filter((row: any) => {
					const st = String(row?.status ?? '').toLowerCase();
					return filterValue === 'pending' ? st === 'pending' : st !== 'pending';
				});
			}
		}
		liveProps = next;
	}

	async function runOperation(label: string, factory: string, method: string, path: string, payload?: unknown): Promise<any> {
		const isOpenChat = factory === 'OpenAgentChat' || label.toLowerCase().includes('open chat');
		if (isOpenChat) {
			if (effectiveMode !== 'live') {
				hubSync?.openChiefChat?.();
				return;
			}
			notify('Direct agent chat is not connected in live mode yet.');
			return;
		}
		if (isSampleInLive) {
			notify('Sample data, not connected yet.');
			throw new Error('Sample data, not connected yet.');
		}
		if (effectiveMode !== 'live') {
			if (factory === 'SubmitAnswer' || PAGE_NAME === 'NeedsYouAnswer') {
				notify('Sample mode: nothing was sent.');
				throw new Error('Sample mode: nothing was sent.');
			}
			notify(\`Sample mode: \${label} — nothing was sent.\`);
			return;
		}
		if (PAGE_NAME === 'NeedsYouAnswer' && (path === '/api/hub-home/chat' || factory === 'SubmitAnswer')) {
			const tokenForSubmit = confirmToken;
			confirmToken = null;
			const res = await submitFirstRealPageAnswer({
				ask: liveProps?.ask,
				itemIdFallback: page.params.itemId,
				payload: payload as any,
				linked: hubSync?.getLinkedSession?.(),
				pending: pendingAnswer,
				confirmToken: tokenForSubmit
			});
			pendingAnswer = res.pending;
			confirmToken = res.confirmToken;
			notify(res.message);
			if (res.ok) return { status: 'sent' };
			throw new Error(res.message);
		}
		notify(\`\${label} is not connected for live writes yet.\`);
		throw new Error(\`\${label} is not connected for live writes yet.\`);
	}

	onMount(() => {
		const recovery = createLiveReadRecovery<Record<string, any>>({
			read: loadLive,
			normalIntervalMs: IS_PROJECT_ROUTE ? 300000 : PAGE_NAME === 'Agents' ? LIVE_REFRESH_INTERVAL_MS.agents :
				PAGE_NAME === 'Plans' ? LIVE_REFRESH_INTERVAL_MS.plans :
				PAGE_NAME === 'Reminders' ? LIVE_REFRESH_INTERVAL_MS.reminders : LIVE_REFRESH_INTERVAL_MS.openAsks,
			isVisible: () => document.visibilityState === 'visible',
			onState: (snap) => {
				revokeConfirmToken(confirmToken);
				confirmToken = null;
				const firstPage = PAGE_NAME === 'NeedsYouList' || PAGE_NAME === 'NeedsYouAnswer';
				const discard = !firstPage && snap.outcome && snap.outcome.status !== 'ready';
				if (discard && snap.outcome?.status === 'stale') {
					snap = { ...snap, outcome: { status: 'error', value: null, error: snap.outcome.error, staleNotice: null } };
				}
				const next = applyLiveRecoverySnapshot({ loading, liveProps: discard ? null : liveProps, loadError, staleNotice, notConnectedMessage }, snap);
				loading = next.loading;
				liveProps = next.liveProps;
				baseProps = next.liveProps;
				loadError = next.loadError;
				staleNotice = next.staleNotice;
				const error = snap.outcome?.error;
				notConnectedMessage = error?.state === 'not-connected' && !error.retryable ? error.message : next.notConnectedMessage;
			}
		});
		liveRecovery = recovery;
		const onCaptureClick = (event: MouseEvent) => {
			if (!hostEl || !event.target || !(event.target instanceof Element) || !hostEl.contains(event.target)) return;
			const formEl = hostEl.querySelector('[data-part="AskAnswerForm"]');
			if (!formEl || !formEl.contains(event.target)) return;
			if (event.target.closest('[data-action="selectOption"], [data-action="selectOther"], [data-action="cancelConfirm"]')) {
				revokeConfirmToken(confirmToken);
				confirmToken = null;
				return;
			}
			const confirmBtn = event.target.closest<HTMLButtonElement>('button.ask-confirm-btn, [data-action="confirmSubmit"]');
			if (confirmBtn) {
				revokeConfirmToken(confirmToken);
				confirmToken = null;
				if (!event.isTrusted || event.eventPhase === 0) return;
				const confirmBox = formEl.querySelector<HTMLElement>('.ask-confirm, #ny-confirm');
				if (!confirmBox || !confirmBox.contains(confirmBtn)) return;
				const boxRect = confirmBox.getBoundingClientRect();
				const btnRect = confirmBtn.getBoundingClientRect();
				const boxStyle = getComputedStyle(confirmBox);
				const btnStyle = getComputedStyle(confirmBtn);
				const styleVisible = (st: CSSStyleDeclaration) =>
					st.display !== 'none' && st.visibility === 'visible' && Number.parseFloat(st.opacity || '1') > 0;
				const visible =
					boxRect.width > 0 &&
					boxRect.height > 0 &&
					btnRect.width > 0 &&
					btnRect.height > 0 &&
					confirmBtn.offsetParent !== null &&
					styleVisible(boxStyle) &&
					styleVisible(btnStyle);
				const enabled = !confirmBtn.disabled && confirmBtn.getAttribute('aria-disabled') !== 'true';
				const activeRadio = formEl.querySelector<HTMLElement>('[role="radio"][aria-checked="true"][data-index]');
				const radioIdx = activeRadio ? Number(activeRadio.dataset.index) : NaN;
				const ask = liveProps?.ask;
				const optLabel =
					Number.isInteger(radioIdx) && radioIdx >= 0
						? String(ask?.options?.[radioIdx]?.label ?? '').trim()
						: '';
				if (visible && enabled && ask?.itemId && ask?.confirm && ask?.question && ask?.since && Number.isInteger(radioIdx) && optLabel) {
					const issued = issueConfirmToken({
						itemId: String(ask.itemId),
						confirm: ask.confirm,
						question: String(ask.question),
						version: String(ask.since),
						optionIndex: radioIdx,
						optionLabel: optLabel,
						event
					});
					confirmToken = issued;
					setTimeout(() => {
						revokeConfirmToken(issued);
						if (confirmToken === issued) confirmToken = null;
					}, 0);
				}
			}
		};
		const onBubbleClick = () => {
			if (confirmToken) {
				revokeConfirmToken(confirmToken);
				confirmToken = null;
			}
		};
		document.addEventListener('click', onCaptureClick, true);
		window.addEventListener('click', onBubbleClick, false);
		const onOnline = () => {
			isOnline = true;
			if (effectiveMode === 'live') void recovery.onOnline();
		};
		const onOffline = () => { isOnline = false; };
		const onVisibility = () => {
			if (document.visibilityState === 'visible' && effectiveMode === 'live') {
				void recovery.onVisible();
			}
		};
		window.addEventListener('online', onOnline);
		window.addEventListener('offline', onOffline);
		document.addEventListener('visibilitychange', onVisibility);
		if (effectiveMode === 'sample') {
			void loadLive();
		} else {
			void recovery.start();
		}
		return () => {
			revokeConfirmToken(confirmToken);
			confirmToken = null;
			selectedOptionIndex = null;
			recovery.stop();
			if (liveRecovery === recovery) liveRecovery = null;
			document.removeEventListener('click', onCaptureClick, true);
			window.removeEventListener('click', onBubbleClick, false);
			window.removeEventListener('online', onOnline);
			window.removeEventListener('offline', onOffline);
			document.removeEventListener('visibilitychange', onVisibility);
		};
	});

	$effect(() => {
		if (effectiveMode === 'sample') void loadLive();
	});

	$effect(() => {
		if (liveProps && hostEl) {
			markUnwiredControls();
		}
	});

	const routeParamProps = $derived.by(() => {
		const out: Record<string, any> = {};
		${isProjectRoute ? "if (page.params.id) out.projectId = page.params.id;" : ''}
		${isTaskRoute ? "if (page.params.id) out.taskId = page.params.id;" : ''}
		${isTasksListRoute ? "const st = page.url.searchParams.get('status')?.trim().toLowerCase(); if (st) out.initialStatus = st;" : ''}
		${p.spec.page === 'Reminders' ? "out.linked = effectiveMode === 'live';" : ''}
		${p.spec.page === 'Scheduled' ? "out.timeZone = 'Europe/Lisbon';" : ''}
		${p.spec.page === 'NeedsYouAnswer' ? "out.sampleMode = effectiveMode === 'sample';" : ''}
		${hasPartIdParam ? "if (page.params.partId) out.partId = page.params.partId;" : ''}
		${hasItemIdParam ? "if (page.params.itemId) out.itemId = page.params.itemId;" : ''}
		return out;
	});

	const actionHandlers: Record<string, (...args: any[]) => void> = {
		${[
			...actionPlan.routes.map((a) => {
				const r = a.route!;
				if (r.includes(':itemId')) {
					return `${JSON.stringify(a.prop)}: (row?: any) => { const id = row?.itemId ?? row?.id ?? page.params.itemId ?? ''; if (id) void goto('/preview' + ${JSON.stringify(r)}.replace(':itemId', encodeURIComponent(String(id)))); }`;
				}
				if (r.includes(':id')) {
					return `${JSON.stringify(a.prop)}: (row?: any) => { const id = row?.id ?? page.params.id ?? ''; if (id) void goto('/preview' + ${JSON.stringify(r)}.replace(':id', encodeURIComponent(String(id)))); }`;
				}
				return `${JSON.stringify(a.prop)}: () => { void goto('/preview' + ${JSON.stringify(r)}); }`;
			}),
			...actionPlan.filters.map(
				(a) =>
					`${JSON.stringify(a.prop)}: () => applyLocalFilter(${JSON.stringify(a.filterKey ?? 'source')}, ${JSON.stringify(a.filterValue ?? a.prop)}, ${JSON.stringify(a.label)})`
			),
			...actionPlan.localToggles.map(
				(a) =>
					`${JSON.stringify(a.prop)}: (row?: any) => { const key = String(row?.id ?? row?.title ?? ${JSON.stringify(a.prop)}); expandedKey = expandedKey === key ? null : key; }`
			),
			...signOutOps.map((a) => `${JSON.stringify(a.prop)}: () => { void hubSync?.signOut?.(); }`),
			...actionPlan.operations.map(
				(a) =>
					`${JSON.stringify(a.prop)}: (payload?: unknown) => runOperation(${JSON.stringify(a.label)}, ${JSON.stringify(a.factory)}, ${JSON.stringify(a.method ?? 'POST')}, ${JSON.stringify(a.path ?? '/')}, payload)`
			)
		].join(',\n\t\t')}
	};
	for (const act of Object.keys(DISABLED_ACTIONS)) {
		if (!(act in actionHandlers)) {
			actionHandlers[act] = () => {};
		}
	}
	if (PAGE_NAME === 'Agents' || PAGE_NAME === 'TaskDetail' || PAGE_NAME === 'Scheduled') {
		const handleOpenChat = () => {
			if (effectiveMode !== 'live') {
				hubSync?.openChiefChat?.();
			}
		};
		actionHandlers.openChat = handleOpenChat;
		actionHandlers.openAgentChat = handleOpenChat;
	}
	if (PAGE_NAME === 'Scheduled') {
		actionHandlers.onRetry = handleRetry;
		actionHandlers.onRangeChange = () => {};
	}
</script>

${
	shellModules?.inlineNoticeImport
		? `{#if loading && !liveProps}
	<InlineNotice message=${JSON.stringify(`Loading ${p.spec.label}...`)} tone="info" busy={true} actions={[]} onAction={() => {}} />
{:else if notConnectedMessage}
	<div data-not-connected="true" data-field={PAGE_NAME === 'Home' ? 'overview' : undefined}>
		<InlineNotice message={notConnectedMessage} tone="info" busy={false} actions={[]} onAction={() => {}} />
	</div>
{:else if loadError && !liveProps}
	<div data-load-error="true" data-field={PAGE_NAME === 'Home' ? 'overview' : undefined}>
		<InlineNotice
			message={loadError}
			tone={/Update the Harness app|Reload this page/i.test(loadError) ? 'warning' : 'error'}
			busy={false}
			actions={/Update the Harness app|Reload this page/i.test(loadError) ? [] : [{ id: 'retry', label: 'Try again', variant: 'secondary' }]}
			onAction={(actionId: string) => { if (actionId === 'retry') handleRetry(); }}
		/>
	</div>
{:else if liveProps}
	{#if staleNotice}
		<div data-stale-notice="true">
			<InlineNotice
				message={staleNotice}
				tone="warning"
				busy={false}
				actions={[{ id: 'retry', label: 'Try again', variant: 'secondary' }]}
				onAction={(actionId: string) => { if (actionId === 'retry') handleRetry(); }}
			/>
		</div>
	{/if}
	{#if effectiveMode === 'live' && PAGE_NAME === 'NeedsYouList' && Array.isArray(liveProps.asks) && liveProps.asks.length === 0 && Number(liveProps.unreadable ?? 0) > 0}
		<div data-unreadable-asks="true">
			<InlineNotice message={formatUnreadableAsksMessage(Number(liveProps.unreadable), false)} tone="warning" busy={false} actions={[]} onAction={() => {}} />
		</div>
	{:else if effectiveMode === 'live' && PAGE_NAME === 'NeedsYouAnswer' && !liveProps.ask && Number(liveProps.unreadable ?? 0) > 0}
		<div data-unreadable-asks="true">
			<InlineNotice
				message={formatUnreadableAsksMessage(Number(liveProps.unreadable), true)}
				tone="warning"
				busy={false}
				actions={[{ id: 'back', label: 'Back to Needs you', variant: 'secondary' }]}
				onAction={(actionId: string) => { if (actionId === 'back') void goto('/preview/needs-you'); }}
			/>
		</div>
	{:else}
		{#if shouldShowConfirmTypedNotice(PAGE_NAME, effectiveMode === 'live', liveProps?.ask)}
			<div data-confirm-typed-notice="true">
				<InlineNotice message={shouldShowConfirmTypedNotice(PAGE_NAME, effectiveMode === 'live', liveProps?.ask) ?? ''} tone="warning" busy={false} actions={[]} onAction={() => {}} />
			</div>
		{/if}
		<div bind:this={hostEl} data-v7-page=${JSON.stringify(p.spec.page)} onclick={handleHostClick}>
			<GeneratedPage {...liveProps} {...routeParamProps} {...actionHandlers} />
            {#if IS_PROJECT_ROUTE && effectiveMode === 'live' && liveProps.part?.sources?.length}
                <section aria-label="Source code">
                    <h2>Source code</h2>
                    {#each liveProps.part.sources as source, index (source.path)}
                        <details open={index === 0} style="min-width:0;overflow-wrap:anywhere;background:var(--hx-color-surface);padding:var(--hx-space-16);border:1px solid var(--hx-color-border);margin-block:var(--hx-space-8)">
                            <summary style="cursor:pointer;font-weight:600">{source.path}</summary>
                            <p style="margin-block:var(--hx-space-12) var(--hx-space-16)"><a style="color:var(--hx-color-primary-ink);text-decoration:underline;text-underline-offset:0.2em" href={source.url} target="_blank" rel="noopener noreferrer">Open on GitHub</a></p>
                            {#if source.code}
                                <div style="tab-size:2;max-height:65vh;overflow:auto;line-height:1.5;font-family:var(--hx-font-family-code)" tabindex="0" role="region" aria-label={source.path}>
                                    <CodeLine text={source.code} mode="wrap" />
                                </div>
                            {:else}
                                <p>Source unavailable for this file.</p>
                            {/if}
                        </details>
                    {/each}
                </section>
            {/if}
		</div>
	{/if}
{/if}`
		: shellModules?.stateFrameImport
		? `<HubPageStateFrame
	title=${JSON.stringify(p.spec.label)}
	status={frameStatus}
	hasData={Boolean(liveProps)}
	errorMessage={loadError ?? ''}
	retrying={loading}
	onRetry={handleRetry}
>
{#if notConnectedMessage}
	<div class="v7-unsynced" role="status" data-not-connected="true">
		<p>{notConnectedMessage}</p>
	</div>
{:else if notSynced}
	<div class="v7-unsynced" role="status" data-not-synced="true">
		<p><strong>Not synced yet:</strong> live data for ${p.spec.label} has not synced for this account yet.</p>
		<button type="button" class="v7-retry" onclick={() => void hubSync?.retry()}>Retry sync</button>
	</div>
{:else if liveProps}
	{#if effectiveMode === 'live' && PAGE_NAME === 'NeedsYouList' && Array.isArray(liveProps.asks) && liveProps.asks.length === 0 && Number(liveProps.unreadable ?? 0) > 0}
		<div class="v7-unsynced" role="status" data-unreadable-asks="true">
			<p>{formatUnreadableAsksMessage(Number(liveProps.unreadable), false)}</p>
		</div>
	{:else if effectiveMode === 'live' && PAGE_NAME === 'NeedsYouAnswer' && !liveProps.ask && Number(liveProps.unreadable ?? 0) > 0}
		<div class="v7-unsynced" role="status" data-unreadable-asks="true">
			<p>{formatUnreadableAsksMessage(Number(liveProps.unreadable), true)}</p>
			<p><a href="/preview/needs-you">← Needs you</a></p>
		</div>
	{:else}
		<div bind:this={hostEl} data-v7-page=${JSON.stringify(p.spec.page)} onclick={handleHostClick}>
			<GeneratedPage {...liveProps} {...routeParamProps} {...actionHandlers} />
            {#if IS_PROJECT_ROUTE && effectiveMode === 'live' && liveProps.part?.sources?.length}
                <section aria-label="Source code">
                    <h2>Source code</h2>
                    {#each liveProps.part.sources as source, index (source.path)}
                        <details open={index === 0} style="min-width:0;overflow-wrap:anywhere;background:var(--hx-color-surface);padding:var(--hx-space-16);border:1px solid var(--hx-color-border);margin-block:var(--hx-space-8)">
                            <summary style="cursor:pointer;font-weight:600">{source.path}</summary>
                            <p style="margin-block:var(--hx-space-12) var(--hx-space-16)"><a style="color:var(--hx-color-primary-ink);text-decoration:underline;text-underline-offset:0.2em" href={source.url} target="_blank" rel="noopener noreferrer">Open on GitHub</a></p>
                            {#if source.code}
                                <div style="tab-size:2;max-height:65vh;overflow:auto;line-height:1.5;font-family:var(--hx-font-family-code)" tabindex="0" role="region" aria-label={source.path}>
                                    <CodeLine text={source.code} mode="wrap" />
                                </div>
                            {:else}
                                <p>Source unavailable for this file.</p>
                            {/if}
                        </details>
                    {/each}
                </section>
            {/if}
		</div>
	{/if}
{/if}
</HubPageStateFrame>`
		: `{#if loading}
	<div class="v7-status" aria-busy="true">Loading ${p.spec.label}...</div>
{:else if notConnectedMessage}
	<div class="v7-unsynced" role="status" data-not-connected="true">
		<p>{notConnectedMessage}</p>
	</div>
{:else if notSynced}
	<div class="v7-unsynced" role="status" data-not-synced="true">
		<p><strong>Not synced yet:</strong> live data for ${p.spec.label} has not synced for this account yet.</p>
		<button type="button" class="v7-retry" onclick={() => void hubSync?.retry()}>Retry sync</button>
	</div>
{:else if loadError}
	<div class="v7-error" role="alert" data-load-error="true">
		<p><strong>Error: Failed to load ${p.spec.label}:</strong> {loadError}</p>
		<button type="button" class="v7-retry" onclick={handleRetry}>Retry</button>
	</div>
{:else if liveProps}
	{#if effectiveMode === 'live' && PAGE_NAME === 'NeedsYouList' && Array.isArray(liveProps.asks) && liveProps.asks.length === 0 && Number(liveProps.unreadable ?? 0) > 0}
		<div class="v7-unsynced" role="status" data-unreadable-asks="true">
			<p>{formatUnreadableAsksMessage(Number(liveProps.unreadable), false)}</p>
		</div>
	{:else if effectiveMode === 'live' && PAGE_NAME === 'NeedsYouAnswer' && !liveProps.ask && Number(liveProps.unreadable ?? 0) > 0}
		<div class="v7-unsynced" role="status" data-unreadable-asks="true">
			<p>{formatUnreadableAsksMessage(Number(liveProps.unreadable), true)}</p>
			<p><a href="/preview/needs-you">← Needs you</a></p>
		</div>
	{:else}
		<div bind:this={hostEl} data-v7-page=${JSON.stringify(p.spec.page)} onclick={handleHostClick}>
			<GeneratedPage {...liveProps} {...routeParamProps} {...actionHandlers} />
            {#if IS_PROJECT_ROUTE && effectiveMode === 'live' && liveProps.part?.sources?.length}
                <section aria-label="Source code">
                    <h2>Source code</h2>
                    {#each liveProps.part.sources as source, index (source.path)}
                        <details open={index === 0} style="min-width:0;overflow-wrap:anywhere;background:var(--hx-color-surface);padding:var(--hx-space-16);border:1px solid var(--hx-color-border);margin-block:var(--hx-space-8)">
                            <summary style="cursor:pointer;font-weight:600">{source.path}</summary>
                            <p style="margin-block:var(--hx-space-12) var(--hx-space-16)"><a style="color:var(--hx-color-primary-ink);text-decoration:underline;text-underline-offset:0.2em" href={source.url} target="_blank" rel="noopener noreferrer">Open on GitHub</a></p>
                            {#if source.code}
                                <div style="tab-size:2;max-height:65vh;overflow:auto;line-height:1.5;font-family:var(--hx-font-family-code)" tabindex="0" role="region" aria-label={source.path}>
                                    <CodeLine text={source.code} mode="wrap" />
                                </div>
                            {:else}
                                <p>Source unavailable for this file.</p>
                            {/if}
                        </details>
                    {/each}
                </section>
            {/if}
		</div>
	{/if}
{/if}`
}

<style>
	.v7-page-toast {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin: 0 0 12px;
		padding: 10px 14px;
		border: 1px solid #c7d2fe;
		border-radius: 10px;
		background: #eef2ff;
		color: #1e3a8a;
		font-size: 13px;
	}
	.v7-page-toast button {
		border: 1px solid #93c5fd;
		border-radius: 6px;
		background: #fff;
		color: #1e3a8a;
		padding: 2px 8px;
		cursor: pointer;
	}
	.v7-status {
		padding: 24px 0;
		color: #5a6674;
		font-size: 15px;
	}
	.v7-unsynced {
		margin: 24px 0;
		padding: 18px 20px;
		border: 1px solid #d97706;
		border-radius: 12px;
		background: #fffbeb;
		color: #92400e;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
	}
	.v7-error {
		margin: 24px 0;
		padding: 18px 20px;
		border: 1px solid #dc2626;
		border-radius: 12px;
		background: #fef2f2;
		color: #991b1b;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
	}
	.v7-retry {
		padding: 8px 16px;
		border-radius: 8px;
		border: 1px solid currentColor;
		background: #ffffff;
		color: inherit;
		font-weight: 600;
		cursor: pointer;
	}
</style>
`;
		writeFileSync(join(routeDir, '+page.svelte'), pageSvelte, 'utf8');
	}
}

function generateDeployMd(
	shell: ReceiptInfo | null,
	pageHeading: ReceiptInfo | null,
	chiefWidget: ReceiptInfo | null,
	feedbackWidget: ReceiptInfo | null,
	resolvedPages: Array<{
		spec: PageSpec;
		receipt: ReceiptInfo | null;
		ready: boolean;
		dataMode: 'live' | 'sample' | 'coming-soon';
		bindings: PlanBindingInfo;
	}>,
	headSha: string,
	tarSha: string,
	sharedReceipts?: {
		actionButton?: ReceiptInfo | null;
		statusPill?: ReceiptInfo | null;
		inlineNotice?: ReceiptInfo | null;
	}
): string {
	const ready = resolvedPages.filter((p) => p.ready);
	const notReady = resolvedPages.filter((p) => !p.ready);
	const verOf = (name: string) => PART_SOURCE_VERSION.get(name) ?? 'kept from v12.1';
	const fbOf = (name: string, isReady: boolean) =>
		!isReady ? 'not accepted yet; coming soon' : verOf(name) === 'v13' ? 'accepted in v13.txt' : 'not yet in v13.txt; kept from v12.1';
	const rows = [
		`| HubPagesShell | shell | ${shell?.fullPassed ? 'PASSED' : shell ? `NOT TESTED (${shell.stoppedAt})` : 'NOT BUILT'} | - | ${shell?.model ?? '-'} | \`${shell?.codeSha256?.slice(0, 12) ?? '-'}\` | ${shell?.receiptPath ?? '-'} | ${verOf('HubPagesShell')} | ${fbOf('HubPagesShell', Boolean(shell))} |`,
		`| PageHeading | shared | ${pageHeading?.fullPassed ? 'PASSED' : pageHeading ? `NOT TESTED (${pageHeading.stoppedAt})` : 'NOT BUILT'} | - | ${pageHeading?.model ?? '-'} | \`${pageHeading?.codeSha256?.slice(0, 12) ?? '-'}\` | ${pageHeading?.receiptPath ?? '-'} | ${verOf('PageHeading')} | ${fbOf('PageHeading', Boolean(pageHeading))} |`,
		...(chiefWidget
			? [
					`| ChiefOfStaffWidget | shell-dock | ${chiefWidget.fullPassed ? 'PASSED' : `NOT TESTED (${chiefWidget.stoppedAt})`} | sample | ${chiefWidget.model} | \`${chiefWidget.codeSha256.slice(0, 12)}\` | ${chiefWidget.receiptPath} | ${verOf('ChiefOfStaffWidget')} | ${fbOf('ChiefOfStaffWidget', true)} |`
				]
			: []),
		...(feedbackWidget
			? [
					`| FeedbackWidget | shell-corner | ${feedbackWidget.fullPassed ? 'PASSED' : `NOT TESTED (${feedbackWidget.stoppedAt})`} | sample | ${feedbackWidget.model} | \`${feedbackWidget.codeSha256.slice(0, 12)}\` | ${feedbackWidget.receiptPath} | ${verOf('FeedbackWidget')} | ${fbOf('FeedbackWidget', true)} |`
				]
			: []),
		...(sharedReceipts?.actionButton
			? [
					`| ActionButton | shared | ${sharedReceipts.actionButton.fullPassed ? 'PASSED' : `NOT TESTED (${sharedReceipts.actionButton.stoppedAt})`} | - | ${sharedReceipts.actionButton.model} | \`${sharedReceipts.actionButton.codeSha256.slice(0, 12)}\` | ${sharedReceipts.actionButton.receiptPath} | ${verOf('ActionButton')} | ${fbOf('ActionButton', true)} |`
				]
			: []),
		...(sharedReceipts?.statusPill
			? [
					`| StatusPill | shared | ${sharedReceipts.statusPill.fullPassed ? 'PASSED' : `NOT TESTED (${sharedReceipts.statusPill.stoppedAt})`} | - | ${sharedReceipts.statusPill.model} | \`${sharedReceipts.statusPill.codeSha256.slice(0, 12)}\` | ${sharedReceipts.statusPill.receiptPath} | ${verOf('StatusPill')} | ${fbOf('StatusPill', true)} |`
				]
			: []),
		...(sharedReceipts?.inlineNotice
			? [
					`| InlineNotice | shared | ${sharedReceipts.inlineNotice.fullPassed ? 'PASSED' : `NOT TESTED (${sharedReceipts.inlineNotice.stoppedAt})`} | - | ${sharedReceipts.inlineNotice.model} | \`${sharedReceipts.inlineNotice.codeSha256.slice(0, 12)}\` | ${sharedReceipts.inlineNotice.receiptPath} | ${verOf('InlineNotice')} | ${fbOf('InlineNotice', true)} |`
				]
			: []),
		...resolvedPages.map(
			(p) =>
				`| ${p.spec.page} | \`/preview${p.spec.route}\` | ${
					p.bindings.uiLocalFields.length > 0
						? `REJECTED (ui-local: ${p.bindings.uiLocalFields.join(', ')})`
						: p.receipt?.fullPassed
							? 'PASSED'
							: p.receipt
								? `NOT TESTED (${p.receipt.stoppedAt})`
								: 'NOT BUILT'
				} | ${p.ready ? (DEFAULT_LIVE_DEPLOY ? p.dataMode : 'sample') : 'coming-soon'} | ${p.receipt?.model ?? '-'} | \`${p.receipt?.codeSha256?.slice(0, 12) ?? '-'}\` | ${p.receipt?.receiptPath ?? '-'} | ${p.ready ? verOf(p.spec.page) : '-'} | ${fbOf(p.spec.page, p.ready)} |`
		)
	].join('\n');

	const relMatch = /(?:^|\/|-)(?:rehearsal-)?(v\d+(?:\.\d+)?(?:-(?:rc|live)\d+)?)(?:-trial|-candidate)?$/.exec(OUT_DIR);
	const releaseTag = relMatch ? relMatch[1] : 'v7';
	const releaseNum = Number(/^v(\d+(?:\.\d+)?)/.exec(releaseTag)?.[1] ?? '7') || 7;
	const isLive1OrLater = /^v13-live\d+/.test(releaseTag);
	const priorPreviewText = isLive1OrLater
		? 'v13-rc3 (`fc764c39`, sample mode; never v7/v8/v9 — those lacked the staging origin override)'
		: releaseNum >= 13
			? 'v12.2 (`d2d74cc8`, sample mode; never v7/v8/v9 — those lacked the staging origin override)'
			: releaseNum >= 12.2
				? 'v12.1 (never v7/v8/v9 — those lacked the staging origin override)'
				: releaseNum >= 12
					? 'v11 `a7c6ae71` (never v7/v8/v9 — those lacked the staging origin override)'
					: 'v10 `49905fd5` (never v7/v8/v9 — those lacked the staging origin override)';
	const allPartEntries: Array<{ name: string; version: string }> = [
		...(shell ? [{ name: 'HubPagesShell', version: verOf('HubPagesShell') }] : []),
		...(pageHeading ? [{ name: 'PageHeading', version: verOf('PageHeading') }] : []),
		...(chiefWidget ? [{ name: 'ChiefOfStaffWidget', version: verOf('ChiefOfStaffWidget') }] : []),
		...(feedbackWidget ? [{ name: 'FeedbackWidget', version: verOf('FeedbackWidget') }] : []),
		...(sharedReceipts?.actionButton ? [{ name: 'ActionButton', version: verOf('ActionButton') }] : []),
		...(sharedReceipts?.statusPill ? [{ name: 'StatusPill', version: verOf('StatusPill') }] : []),
		...(sharedReceipts?.inlineNotice ? [{ name: 'InlineNotice', version: verOf('InlineNotice') }] : []),
		...ready.map((p) => ({ name: p.spec.page, version: verOf(p.spec.page) }))
	];
	const acceptedV13Parts = allPartEntries.filter((e) => e.version === 'v13').map((e) => e.name);
	const keptV121Parts = allPartEntries.filter((e) => e.version !== 'v13').map((e) => e.name);
	const whatsNewSection =
		releaseNum >= 13
			? `\n## What is new against ${isLive1OrLater ? 'v13-rc3' : /^v13-rc([3-9]|\d{2,})/.test(releaseTag) ? 'v13-rc2' : 'v12.2'}\n\n- **Accepted \`v13\` parts (${acceptedV13Parts.length}):** ${acceptedV13Parts.map((n) => `\`${n}\``).join(', ') || 'none'}.\n- **Kept from \`v12.1\` (${keptV121Parts.length}):** ${keptV121Parts.map((n) => `\`${n}\``).join(', ') || 'none'} (generated directly from the receipt table below).\n- **Live wrapper & retired-path cleanup:** \`InlineNotice\` + \`ActionButton\` render live states (loading, not connected, connection lost, error + Try again); retired \`SyncHubTables\` / \`hub_*\` paths removed; 120px phone bottom clearance above the floating Chief button.\n`
			: releaseNum >= 12.2
				? `\n## What is new against v12.1\n\n- **Base pages unchanged:** Same 17 accepted pages + \`ChiefOfStaffWidget\` as \`v12.1\`; \`FeedbackWidget\` planned for \`v13\`.\n- **Live mode wrapper (\`HUB_PREVIEW_DATA_MODE=live\`):** Clean empty base (zero sample bleed), epoch-ms to ISO and underscore status formatting, \`NeedsYouAnswer\` lookup by \`itemId\` + \`unreadable\` handling, strict \`homeChatInput\` payloads with \`Queued\`/\`Sent\`/\`Not delivered\` polling, 60s visibility-gated refresh, \`Home\`/\`Settings\`/\`Vault\` marked as \`Sample data, not connected yet\`, live disabled reasons visible inline.\n- **Sample honesty & notices:** Single non-overlapping notice bar, dropped \`switched scope\` / \`Filter:\` notices, honest \`NeedsYouAnswer\` sample rejection (never \`Answer sent\`), \`Open chat\` opens Chief drawer in sample mode.\n`
				: '';
	const hasFeedbackMounted = connectedFeedback;
	const hasChiefMounted = ALLOWED_PAGES.has('ChiefOfStaffWidget');
	const knownFaults = [
		!hasFeedbackMounted ? '- Feedback hidden until both local receivers are ready.' : null,
		ready.some((p) => p.spec.page === 'Home' && p.receipt?.codeSha256?.startsWith('b3c8ece23a'))
			? ready.some((p) => p.spec.page === 'NeedsYouList')
				? '- **Home (`014534`, `b3c8ece23a`):** The status line runs words together and gives no quota amount (fix in `v13`); `View blocked` opens `/preview/tasks`.'
				: '- **Home (`014534`, `b3c8ece23a`):** The status line runs words together and gives no quota amount (fix in `v13`); `View blocked` opens the whole task list (`/preview/tasks`); `Open inbox` goes to `Needs you` (`Coming soon`).'
			: null,
		releaseNum < 13
			? '- **Layout alignment:** Page contents start at different left edges (`Needs you`, `Settings`, `Reminders`, and `Projects` are centred narrower than `Home` and `Tasks`).'
			: null,
		isLive1OrLater
			? '- **Navigation in live mode (no path without direct link):** `HubPagesShell` (`v12.1`) has no `"Needs you"` entry in the side menu, and in live mode `Home` shows `"Not connected here yet"` (no `Open inbox` tile). Use the direct link: `https://hub-fmpprv.dafuga-harness.pages.dev/preview/needs-you`.'
			: '- **Navigation:** No `"Needs you"` entry in the side menu (reached from `Home` → `Open inbox`).',
		ready.some((p) => p.spec.page === 'Agents' && p.receipt?.codeSha256?.startsWith('c9e8830855'))
			? '- **Agents (`024557`, `c9e8830855`):** Card grid is slightly off-centre on tablet/phone and shows `"Active· Primary Mac"`.'
			: null,
		hasChiefMounted
			? '- **Chief of Staff chat (`030004`, `43df97aee9`):** Says `"linked"` in sample mode, status dot stays green with `"No computer linked"`, and time divider renders raw `HH:MM` (fix in `v13`).'
			: null,
		ready.some((p) => p.spec.page === 'NeedsYouAnswer')
			? '- **Explorer tile `"Ask answer form"` (`AskAnswerForm`):** Uses a crop of the form from the populated `NeedsYouAnswer` page picture rather than the standalone component picture (whose sample had an option without text).'
			: null,
		ready.some((p) => p.spec.page === 'Projects' && p.receipt?.codeSha256?.startsWith('f5284f4b48'))
			? ready.some((p) => p.spec.page === 'ProjectDetail')
				? '- **Projects (`011431/_fallback_hydrogen`, `f5284f4b48`):** `Open project` on every card currently points to the literal `/projects/:id` instead of the card\'s own ID (clicking it opens the `Reports Portal` `Project detail` page with working `Explore parts` navigation); cards label the creation date as `Updated` and print it raw (fixed once the new `Projects` build with label `Created` is included).'
				: '- **Projects (`011431/_fallback_hydrogen`, `f5284f4b48`):** `Open project` on every card currently points to the literal `/projects/:id` instead of the project\'s own ID (clicking it lands cleanly on the `Project detail` `Coming soon` page, never an error); cards label the creation date as `Updated` and print it raw (fixed once the new `Projects` build with label `Created` is included).'
			: ready.some((p) => p.spec.page === 'Projects' && p.receipt?.codeSha256?.startsWith('fa034eecbd'))
				? '- **Projects (`034008`, `fa034eecbd`):** Project tiles say `"No screenshot yet"` until `v13`.'
				: null,
		ready.some((p) => p.spec.page === 'Scheduled' && p.receipt?.codeSha256?.startsWith('6f59b45ab0'))
			? '- **Scheduled (`011431/_fallback_hydrogen`, `6f59b45ab0`):** Filter buttons (`All`, `Tracker`, `Claude`) show no active/selected highlight; source names render in lowercase; `Open chat` buttons are disabled in preview (`Agent chat is not available in preview`, same as Chief of Staff).'
			: null,
		ready.some((p) => p.spec.page === 'Agents' && p.receipt?.codeSha256?.startsWith('84ac5901f9'))
			? '- **Agents (`013210`, `84ac5901f9`):** `HubAgentsPage` passes no `openChat` callback to `AgentCard`; `Open chat` buttons are disabled in preview (`Agent chat is not available in preview`, same as Scheduled and Chief of Staff).'
			: null,
		ready.some((p) => p.spec.page === 'Vault' && p.receipt?.codeSha256?.startsWith('98f1700619'))
			? '- **Vault (`013211`, `98f1700619`):** `Review` and `History` have no effect (empty default callbacks) so both are disabled in preview with a hint; sample data shows one approved request under Pending.'
			: null,
		ready.some((p) => p.spec.page === 'Settings' && p.receipt?.codeSha256?.startsWith('5269a1dcdf'))
			? '- **Settings (`014108`, `5269a1dcdf`):** On desktop the card is narrower than designed and its width follows the content; Usage shows a raw id (`subscription-1`); double empty sentences. `Sign out` calls the real preview sign-out (`session.signOut()`).'
			: null,
		ready.some((p) => p.spec.page === 'Plans' && p.receipt?.codeSha256?.startsWith('ca8afa6957'))
			? '- **Plans (`013933`, `ca8afa6957`, fallback):** `Open steps` is disabled in preview with a hint (`Plan steps view is not available in preview yet`); a better Plans build is in progress.'
			: null,
		ready.some((p) => p.spec.page === 'Reminders' && p.receipt?.runTime === '011430')
			? '- **Reminders (`011430`):** Cosmetic layout fault accepted — the `Reminders` title block touches the card at all sizes (desktop, tablet, phone; no gap between title and card); the card itself renders at all three sizes.'
			: null,
		ready.some((p) => p.spec.page === 'Home')
			? '- **Unready pages:** All pages without a full passed, coordinator-accepted receipt show `Coming soon`.'
			: '- **Unready pages:** All pages without a full passed, coordinator-accepted receipt show `Coming soon`; `/preview/home` shows tiles linking directly to every ready page.',
		!hasChiefMounted
			? '- **Preview-only controls:** Chief of Staff dock button is disabled with an explanatory tooltip in preview.'
			: null
	]
		.filter(Boolean)
		.join('\n');

	const isRc3OrLater = /^v13-rc([3-9]|\d{2,})/.test(releaseTag);
	const rollbackTag = isLive1OrLater ? 'v13-rc3' : isRc3OrLater ? 'v13-rc2' : releaseNum >= 13 ? 'v12.2' : releaseNum >= 12.2 ? 'v12.1' : releaseNum >= 12 ? 'v11' : releaseNum >= 11 ? 'v10' : 'v6';
	const howToTestLines = isLive1OrLater
		? [
				'1. Open [Needs you](https://hub-fmpprv.dafuga-harness.pages.dev/preview/needs-you) once Step 4 is complete — you should see your real Mac questions over the encrypted link (no `Sample data` pill, no personal items).',
				'2. Tap an option on a normal question and submit — you should see `"Answer sent"` only after your Mac confirms delivery.',
				'3. On a `deploy`, `money`, or `secret` question, `"Please answer this one on your Mac or phone"` appears before typing: typed answers are not sent, while tapping an option works after the explicit second confirmation step.',
				'4. Right after installing the Mac app, the page may briefly say `"Your Mac could not read the Tracker. Try again."` — it retries automatically (5 s → 60 s) and keeps the last good list with `"Shown as of HH:MM"` if a later read fails.',
				'5. Other pages (`/preview/home`, `/preview/tasks`, `/preview/reminders`, etc.) show `"Not connected here yet"` in live mode because they are not wired yet (zero sample rows, zero fake zeros).'
			].join('\n')
		: [
				'1. Open `/preview/home` — you should see the 4 status cards and linked computer/quota line aligned with all other pages.',
				'2. Open `/preview/needs-you` → click `Answer` — you should see the updated answer form; submitting in sample mode shows `"Sample mode: nothing was sent."` with 0 writes.',
				'3. Open `/preview/vault` — you should see the updated Vault page in sample mode with the `Sample data` pill.',
				'4. Open `/preview/projects` → click `Reports Portal` → `Explore parts` — you should see real project screenshots and full Page / Component / Factory detail pages.',
				hasFeedbackMounted ? '5. Feedback sits beside Chief. Sample mode cannot send.' : '5. Feedback is hidden.'
			].join('\n');
	return `# Hub ${releaseTag}${OUT_DIR.includes('rehearsal-') ? ' REHEARSAL · NOT FOR DEPLOY (unaccepted bundles)' : ` · Opus preview only (${IS_TRIAL ? 'NOT FOR DEPLOY — TRIAL BUILD' : OUT_DIR.endsWith('-candidate') ? 'CANDIDATE — NOT RELEASED' : 'VERIFIED RECEIPTS'})`}

## What's new / how to test

${howToTestLines}

## Not in here yet

- ${isLive1OrLater ? 'Tasks board, calendar (`Scheduled` stays on `v12.1`), new chat (`ChiefOfStaffWidget` stays on `v12.1`), new page frame (`HubPagesShell` stays on `v12.1`), and live reads for pages other than `Needs you`.' : 'Tasks board, calendar (`Scheduled` stays on `v12.1`), new chat (`ChiefOfStaffWidget` stays on `v12.1`), new page frame (`HubPagesShell` stays on `v12.1`), and real data (Wave 2; live mode stays off).'}
- ${notReady.length ? `Unready routes (\`Coming soon\`): ${notReady.map((p) => p.spec.page).join(', ')}.` : 'All 20 routes are mounted.'}

## Needed for live (turnkey deploy order & rollback — no secrets here)

1. **Step 1 — Relay origin allow-list (\`harness-relay\`, together with this deploy, not earlier):**
   - Note the current \`HARNESS_RELAY_ALLOWED_ORIGINS\` value on \`harness-relay\` locally (do not commit it).
   - Check production Hub (\`09c83f2c\`) works before the change.
   - **ADD** exact origin \`https://hub-fmpprv.dafuga-harness.pages.dev\` (comma/space separated, **no wildcard**, keep all existing origins).
   - Check production Hub (\`09c83f2c\`) still works after the change.
   - Verify unknown-origin refusal: send a WebSocket upgrade to the relay with \`Origin: https://untrusted.example\` and confirm **\`403 origin-denied\`** (\`ConnectGuardMiddleware.ts:28-29\`).
   - *Rollback Step 1:* restore the noted previous \`HARNESS_RELAY_ALLOWED_ORIGINS\` value on \`harness-relay\` and re-check production Hub.
2. **Step 2 — Deploy this package with \`HUB_PREVIEW_DATA_MODE\` still OFF (\`unset\` or \`sample\`):**
   - Verify \`REMOTE_HOSTS\` and \`HARNESS_RELAY_ORIGIN\` are bound on \`dafuga-harness\` Preview (\`hub-fmpprv\`); keep \`HUB_PREVIEW_DATA_MODE\` unset / \`sample\`.
   - Sample mode makes **0 requests** to \`/api/remote/*\` or \`harness-relay\` (verified by \`fastSmoke\`).
   - *Rollback Step 2:* redeploy \`${rollbackTag}\` (see Rollback section below).
3. **Step 3 — Pre-live gate (BOTH required before switching live mode ON):**
   - Confirm the Mac app built from \`40ac2e76a68bed1a6a1670117227d4517f743e1d\` or later (\`#2040\`) is installed and running on Daniel's primary Mac.
   - **Scope:** ONLY \`Needs you\` (\`NeedsYouList\` + \`NeedsYouAnswer\`) is wired for live reads in \`${releaseTag}\`; all other pages show \`"Not connected here yet"\` because they are not wired yet.
   - Confirm the PR #2022 privacy & linked-read tests pass on the deployed commit:
     \`\`\`sh
     (cd packages/hub && bun x vitest run test/utils/hub-linked-open-asks.test.ts test/utils/hub-linked-answers.test.ts test/services/networking-security/linked-reads.test.ts) &&
     (cd packages/desktop && bun x vitest run test/services/remote-device-home.test.ts)
     \`\`\`
4. **Step 4 — Switch \`HUB_PREVIEW_DATA_MODE=live\` on Preview and redeploy the SAME package:**
   - Only after Steps 1–3 pass.
   - **Where to set it:** Cloudflare Dashboard → Workers & Pages → \`dafuga-harness\` → Settings → Variables and Secrets → **Preview** ONLY (**never** Production).
   - **Redeploy required (Cloudflare Pages env vars apply only to new deployments):** redeploy the exact same frozen \`${releaseTag}\` package (zero rebuild):
     \`\`\`sh
     cd /Users/danielfugere/projects/harness-hub-preview &&
     echo '${tarSha}  preview-artifacts/${releaseTag}/build.tgz' | shasum -a 256 -c - &&
     ./node_modules/.bin/wrangler pages deploy preview-artifacts/${releaseTag}/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash ${headSha} --commit-message "Hub ${releaseTag} enable live mode" --commit-dirty=true
     \`\`\`
   - **Verify Production is unchanged:** confirm \`Production\` deployment remains \`09c83f2c\`, \`Production\` Variables and Secrets has no \`HUB_PREVIEW_DATA_MODE\`, and production Hub loads normally.
   - **Post-Step-4 live check (do NOT write down or photograph any real content):** open \`https://hub-fmpprv.dafuga-harness.pages.dev/preview/needs-you\` and confirm only: list is visible (or retries automatically if Tracker is still warming up), no \`Sample data\` pill, question count is plausible, no personal items appear.
   - *Rollback Step 4:* unset \`HUB_PREVIEW_DATA_MODE\` (or set it to \`sample\`) under **Preview** only, then redeploy the exact same frozen \`${releaseTag}\` package using the same \`shasum\` + \`wrangler pages deploy\` command above (and re-check Production \`09c83f2c\` is unchanged).
- **Phone clearance (\`x7t8pc\`):** \`.v7-page-frame\` includes \`120px\` bottom padding on \`<= 640px\` so \`"Submit answer"\` scrolls completely clear of the floating Chief button.

> **${isLive1OrLater ? 'Live mode is OFF at the first deploy (Step 2) and is turned ON in Step 4 after Steps 1–3 pass.' : `${releaseTag} shows sample data. Live mode must stay off: the list APIs would show empty pages.`}**
> - \`${releaseTag}\` reads Cloudflare Pages runtime env var \`HUB_PREVIEW_DATA_MODE\` per request (default \`sample\`, never hardcoded at build time and not set in \`wrangler.jsonc\`).
> - Static preview pictures under \`packages/hub/static/part-previews/\` are always generated from Sample mode / accepted TestFactory proofs, never from live data.

Project \`dafuga-harness\` on Cloudflare Pages, nonproduction branch \`hub-fmpprv\`. Use [the branch alias](https://hub-fmpprv.dafuga-harness.pages.dev/preview). Do not use a deployment hash URL for Google login. ${priorPreviewText} is the prior preview. Keep it for rollback. Production \`09c83f2c\` must remain untouched.
${whatsNewSection}
## Page receipts & data modes

- **Included pages (${ready.length}):** ${ready.map((p) => `${p.spec.page} (${DEFAULT_LIVE_DEPLOY ? p.dataMode : 'sample'}${!DEFAULT_LIVE_DEPLOY && p.dataMode === 'live' ? ', live via HUB_PREVIEW_DATA_MODE=live' : ''})`).join(', ') || 'none'}
- **Not ready / Coming soon (${notReady.length}):** ${notReady.map((p) => p.spec.page).join(', ') || 'none'}

| Page | Route | Receipt status | Data mode | Model | Code SHA256 | Receipt path | Version | Fallback reason |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${rows}

## Known faults

${knownFaults}

## Preflight

- Confirm authenticated Wrangler account, project \`dafuga-harness\`, branch \`hub-fmpprv\`, and unchanged production \`09c83f2c\`.
- Confirm Preview auth/origin bindings (names only, never secret values): \`HARNESS_ENVIRONMENT=staging\`, \`HARNESS_PUBLIC_ORIGIN\`, \`HARNESS_SESSION_SECRET\`, \`HARNESS_GOOGLE_CLIENT_ID\`, Pages assets, \`nodejs_compat\`.
- Confirm \`HUB_PREVIEW_DATA_MODE\` is **unset or \`sample\`** ${isLive1OrLater ? 'for the Step 2 first deploy (turned ON only in Step 4 after Steps 1–3 pass).' : '(live mode must stay off: the `hub_*` list APIs would show empty pages).'}
- Deploying this package does not run migrations and does not overwrite \`HUB_PREVIEW_DATA_MODE\`.
- **Bundle structure (same as v6):** \`cloudflare-tmp/\` and \`output/\` alongside \`cloudflare/\` are required runtime sibling dependencies imported by \`cloudflare/_worker.js\` (\`../output/server/index.js\` and \`../cloudflare-tmp/manifest.js\`); keep all three directories together when deploying \`preview-artifacts/${releaseTag}/cloudflare\`.
- Authorized Google JS origin remains \`https://hub-fmpprv.dafuga-harness.pages.dev\`.

## Deploy from the primary Mac

Artifact frozen from commit \`${headSha}\`. Do not rebuild.

\`\`\`sh
cd /Users/danielfugere/projects/harness-hub-preview &&
echo '${tarSha}  preview-artifacts/${releaseTag}/build.tgz' | shasum -a 256 -c - &&
./node_modules/.bin/wrangler pages deploy preview-artifacts/${releaseTag}/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash ${headSha} --commit-message "Hub ${releaseTag} verified Ember pages" --commit-dirty=true
\`\`\`

## Verify before sharing

1. **Real-alias auth challenge check FIRST (before sharing):** on \`https://hub-fmpprv.dafuga-harness.pages.dev\`, verify same-origin \`POST /api/auth/challenge\` returns **200**, foreign \`Origin\` returns **403**, missing \`Origin\` returns **403**, and \`GET /api/projects/harness\` signed out returns **401**.
2. Signed out at \`/preview\`: centered Harness mark, heading, description and light Google button only (no "Sign-in is not configured" or "The request did not come from this site").
3. HTML \`Referrer-Policy\` header and \`meta[name=referrer]\` on \`/preview\` and \`/preview/tasks\` equal \`strict-origin-when-cross-origin\`. API responses and redirects retain \`no-referrer\`.
4. Signed in (Step 2 sample deploy): \`HubPagesShell\` persists across sidebar clicks (no reload), \`/preview/needs-you\` shows sample questions with the \`Sample data\` pill and 0 relay requests, submitting in sample mode shows \`"Sample mode: nothing was sent."\` with 0 writes, and phone \`Submit answer\` scrolls clear of the floating chat button.
5. Signed in (after Step 4 live deploy — do NOT record or photograph any real content): open \`https://hub-fmpprv.dafuga-harness.pages.dev/preview/needs-you\` and confirm list is visible, no \`Sample data\` pill, question count is plausible, no personal items appear, and other pages show \`"Not connected here yet"\`.
6. Report preview ID and verification results to \`hkcgxz\` and \`9b29r4\`.

## Rollback

Do **NOT** delete the deployment (deleting leaves the \`hub-fmpprv\` alias at 404), and do **NOT** roll back to \`v7\`, \`v8\`, or \`v9\` (they lacked the staging origin override). Roll back by redeploying the previous good artifact **\`${rollbackTag}\`**:

\`\`\`sh
cd /Users/danielfugere/projects/harness-hub-preview &&
${
	isLive1OrLater
		? "echo 'b73ea4b7da683c15139711a8bf8a2e74827a71fdc2dae8ac6760a8ab0b170df8  preview-artifacts/v13-rc3/build.tgz' | shasum -a 256 -c - &&\n./node_modules/.bin/wrangler pages deploy preview-artifacts/v13-rc3/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash a518ac276e3ac266fa7d736cf7910b67680de6cc --commit-message \"Rollback hub-fmpprv to Hub v13-rc3\" --commit-dirty=true"
		: isRc3OrLater
		? "echo '8f756e8bf9f8c35ae1160fe2e8657befe9590c80fbffd45807f69096dc68f239  preview-artifacts/v13-rc2/build.tgz' | shasum -a 256 -c - &&\n./node_modules/.bin/wrangler pages deploy preview-artifacts/v13-rc2/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash f5738f80c10bfc327fcb9bd46736be9b46e4596f --commit-message \"Rollback hub-fmpprv to Hub v13-rc2\" --commit-dirty=true"
		: releaseNum >= 13
			? "echo '0cf789aabec921c38476c50a76a68f851bd141d8a48669063772ce7ea6b72d8c  preview-artifacts/v12.2/build.tgz' | shasum -a 256 -c - &&\n./node_modules/.bin/wrangler pages deploy preview-artifacts/v12.2/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash 5e3585479fb38fe0959252d5cfed4248c25ea379 --commit-message \"Rollback hub-fmpprv to Hub v12.2\" --commit-dirty=true"
			: releaseNum >= 12.2
				? "echo 'b4efb8c8dc0391555936f52f9bdc9393a71f1db5bd66e2136b3b0c771d6b6f0e  preview-artifacts/v12.1/build.tgz' | shasum -a 256 -c - &&\n./node_modules/.bin/wrangler pages deploy preview-artifacts/v12.1/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash 6105d87740c02486cbd83ab0f4ec94da1ba93581 --commit-message \"Rollback hub-fmpprv to Hub v12.1\" --commit-dirty=true"
				: releaseNum >= 12
					? "echo 'e231e4728d5b69be558dfcae3661f203e42733ec5aa3a909cadbb1b37e47f51d  preview-artifacts/v11/build.tgz' | shasum -a 256 -c - &&\n./node_modules/.bin/wrangler pages deploy preview-artifacts/v11/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash ca4ba26e52d2433496119e591a917d1adb375799 --commit-message \"Rollback hub-fmpprv to Hub v11\" --commit-dirty=true"
					: releaseNum >= 11
						? "echo 'd190bab60a03f4d57a43f4fd9b23065abf35b0a8af9418aef87076ebea72246f  preview-artifacts/v10/build.tgz' | shasum -a 256 -c - &&\n./node_modules/.bin/wrangler pages deploy preview-artifacts/v10/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash 29137043e720234b1bf11f05b00479062c7bf4bf --commit-message \"Rollback hub-fmpprv to Hub v10\" --commit-dirty=true"
						: "echo 'e50ec7cabb8fd9194c081375f001c76262dce5fd1977049d3c36dac87544040e  preview-artifacts/v6/build.tgz' | shasum -a 256 -c - &&\n./node_modules/.bin/wrangler pages deploy preview-artifacts/v6/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash 75637cb63fbf4d4ab86ee11d38a1dc58c05eb4a4 --commit-message \"Rollback hub-fmpprv to Hub v6\" --commit-dirty=true"
}
\`\`\`
Verify the alias serves \`${rollbackTag}\` again (same-origin \`POST /api/auth/challenge\` = 200) and production \`09c83f2c\` is unchanged.
`;
}

async function verifyBuiltCloudflareLocally(
	cloudflareDir: string,
	outDir: string,
	workerCheck?: BuiltWorkerCheckResult
): Promise<Record<string, any>> {
	const port = 8794;
	const localD1Dir = join(outDir, 'mock-d1-' + process.pid);
	execFileSync(
		join(ROOT, 'node_modules/.bin/wrangler'),
		[
			'd1',
			'migrations',
			'apply',
			'harness-hub-development',
			'--local',
			'--persist-to',
			localD1Dir,
			'--config',
			join(ROOT, 'packages/hub/wrangler.jsonc')
		],
		{ cwd: ROOT, stdio: 'ignore' }
	);
	const server = spawn(
		join(ROOT, 'node_modules/.bin/wrangler'),
		[
			'pages',
			'dev',
			cloudflareDir,
			'--ip',
			'127.0.0.1',
			'--port',
			String(port),
			'--persist-to',
			localD1Dir,
			'--d1',
			'DB=00000000-0000-0000-0000-000000000000',
			'--binding',
			'HARNESS_ENVIRONMENT=local',
			'--binding',
			`HARNESS_PUBLIC_ORIGIN=http://127.0.0.1:${port}`,
			'--binding',
			'HARNESS_SESSION_SECRET=test-session-secret-0000000000000000000000000000',
			'--binding',
			'HARNESS_GOOGLE_CLIENT_ID=1234567890-testclient.apps.googleusercontent.com',
			'--no-show-interactive-dev-session'
		],
		{
			cwd: localD1Dir,
			stdio: ['ignore', 'pipe', 'pipe']
		}
	);
	let serverLog = '';
	server.stdout.on('data', (d) => (serverLog += d.toString()));
	server.stderr.on('data', (d) => (serverLog += d.toString()));

	const baseUrl = `http://127.0.0.1:${port}`;
	const waitReady = async () => {
		const deadline = Date.now() + 25_000;
		while (Date.now() < deadline) {
			try {
				const r = await fetch(`${baseUrl}/preview`);
				if (r.status > 0) return;
			} catch {
				// wait
			}
			await new Promise((r) => setTimeout(r, 300));
		}
		throw new Error(`wrangler pages dev did not start on ${baseUrl}:\n${serverLog.slice(-800)}`);
	};

	const hashDir = (dir: string): string => {
		const h = createHash('sha256');
		const walk = (cur: string) => {
			for (const ent of readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
				const full = join(cur, ent.name);
				if (ent.isDirectory()) walk(full);
				else if (ent.isFile()) {
					h.update(relative(dir, full) + '\0');
					h.update(readFileSync(full));
					h.update('\0');
				}
			}
		};
		walk(dir);
		return h.digest('hex');
	};
	const cloudflareSha256 = hashDir(cloudflareDir);
	const retiredPaths = scanRetiredPaths(cloudflareDir);
	const report: Record<string, any> = { baseUrl, cloudflareSha256, retiredPaths, workerCheck: workerCheck ?? null, signedOut: {}, viewports: [], errors: [] };
	try {
		await waitReady();

		// 1. Signed-out HTTP checks: Referrer-Policy + 401 on /api/projects/harness
		const htmlRes = await fetch(`${baseUrl}/preview`);
		const htmlText = await htmlRes.text();
		const apiRes = await fetch(`${baseUrl}/api/projects/harness`);
		report.signedOut = {
			previewStatus: htmlRes.status,
			referrerHeader: htmlRes.headers.get('referrer-policy'),
			hasMetaReferrer: htmlText.includes('content="strict-origin-when-cross-origin"'),
			apiProjectsStatus: apiRes.status,
			apiReferrerHeader: apiRes.headers.get('referrer-policy')
		};

		// 2. Playwright headless checks across 3 viewports (desktop 1440, tablet 768, phone 390):
		//    (a) Signed-out LoginPanel + Referrer-Policy
		//    (b) Signed-in link crawl with synthetic /api/session route intercept proving HubPagesShell persists (no reload),
		//        error+Retry on failed live fetch, and Sample data banner on sample pages.
		const chromium = await loadChromium(ROOT);
		const browser = await chromium.launch({ headless: true });
		try {
			for (const vp of [
				{ name: 'desktop', width: 1440, height: 900 },
				{ name: 'tablet', width: 768, height: 1024 },
				{ name: 'phone', width: 390, height: 844 }
			]) {
				const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
				const p = await ctx.newPage();
				const pageErrors: string[] = [];
				p.on('pageerror', (e) => pageErrors.push(String(e)));
				// Stub Google GSI client script so zero requests go to Google while the real sign-in UI renders
				await p.route('https://accounts.google.com/**', (route) =>
					route.fulfill({
						status: 200,
						contentType: 'application/javascript',
						body: `window.google = { accounts: { id: { initialize: function() {}, renderButton: function(el) { el.innerHTML = '<button type="button" data-stub-google-btn="true" style="height:40px;padding:0 20px;border:1px solid #dadce0;border-radius:4px;background:#fff;color:#3c4043;font:500 14px/1 system-ui,sans-serif">Sign in with Google</button>'; } } } };`
					})
				);
				await p.goto(`${baseUrl}/preview`, { waitUntil: 'domcontentloaded' });
				await p.waitForTimeout(500);
				const metrics = await p.evaluate(() => {
					const mainText = (document.querySelector('main')?.innerText ?? document.body.innerText ?? '').trim();
					const hasForbiddenError = /Sign-in is not configured|The request did not come from this site|origin-denied|Unable to|error/i.test(mainText);
					const alertText = Array.from(document.querySelectorAll('[role="alert"]'))
						.map((el) => (el.textContent ?? '').trim())
						.filter(Boolean);
					return {
						scrollWidth: document.documentElement.scrollWidth,
						innerWidth: window.innerWidth,
						hasLoginPanel: Boolean(document.querySelector('main.v7-auth')),
						hasGoogleButton: Boolean(document.querySelector('[data-stub-google-btn="true"], iframe[src*="google"]')),
						hasForbiddenError,
						alertText,
						metaReferrer: document.querySelector('meta[name="referrer"]')?.getAttribute('content') ?? null
					};
				});
				await p.screenshot({ path: join(outDir, `signed-out-${vp.name}.png`), fullPage: true, animations: 'disabled' });
				if (metrics.hasForbiddenError || metrics.alertText.length > 0 || !metrics.hasGoogleButton) {
					report.errors.push(`Signed-out ${vp.name} failed: forbiddenError=${metrics.hasForbiddenError} alerts=${JSON.stringify(metrics.alertText)} googleBtn=${metrics.hasGoogleButton}`);
				}
				report.viewports.push({ ...vp, ...metrics, pageErrors });
				await ctx.close();
			}

			// Signed-in client-side link crawl (desktop)
			const sCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
			const sp = await sCtx.newPage();
			const crawlErrors: string[] = [];
			sp.on('pageerror', (e) => crawlErrors.push(String(e)));
			await sp.route('**/api/auth/status', (route) =>
				route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: JSON.stringify({
						state: 'authenticated',
						actor: { id: 'actor-trial', name: 'Sam Example', email: 'sam@example.com' },
						googleClientId: 'trial-client-id'
					})
				})
			);
			await sp.route('**/api/sync/hub-tables', (route) =>
				route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ syncedAt: Date.now(), tables: {} }) })
			);
			await sp.goto(`${baseUrl}/preview/plans`, { waitUntil: 'domcontentloaded' });
			await sp.waitForTimeout(500);
			await sp.evaluate(() => {
				const el = document.querySelector('[data-v7-shell="persistent"]');
				if (el) (el as any).__v7Marker = 'kept';
			});
			const crawl: any[] = [];
			for (const href of ['/home', '/tasks', '/reminders', '/agents', '/projects', '/scheduled', '/plans', '/settings', '/vault']) {
				const link = sp.locator(`nav.sidebar a[href="${href}"]`).first();
				if ((await link.count()) > 0) {
					await link.click();
					await sp.waitForTimeout(250);
					const info = await sp.evaluate(() => ({
						pathname: location.pathname,
						shellPersisted: (document.querySelector('[data-v7-shell="persistent"]') as any)?.__v7Marker === 'kept',
						sampleBanner: Boolean(document.querySelector('[data-sample-banner="true"]')),
						loadErrorWithRetry: Boolean(document.querySelector('[data-load-error="true"] button.v7-retry')),
						comingSoon: Boolean(document.querySelector('[data-coming-soon="true"]')),
						pagePart: document.querySelector('[data-v7-page]')?.getAttribute('data-v7-page') ?? null
					}));
					crawl.push({ href, ...info });
				}
			}
			report.signedInCrawl = { crawl, crawlErrors };

			// 2b. Fast pre-acceptance smoke gate (<1 min): every ready route at 1440/768/390 has visible h1, content in main, 0 console/page errors
			const smokeFailures: string[] = [];
			const smokeRoutes = [
				'/preview/home', '/preview/needs-you', '/preview/needs-you/ask-1', '/preview/tasks', '/preview/tasks/task-1',
				'/preview/reminders', '/preview/agents', '/preview/projects', '/preview/projects/reports-portal',
				'/preview/scheduled', '/preview/plans', '/preview/settings', '/preview/vault',
				'/preview/projects/reports-portal/parts', '/preview/projects/reports-portal/parts/pages',
				'/preview/projects/reports-portal/parts/components', '/preview/projects/reports-portal/parts/factories',
				'/preview/projects/reports-portal/parts/pages/HubHomePage',
				'/preview/projects/reports-portal/parts/components/AgentCard',
				'/preview/projects/reports-portal/parts/factories/ReadTasks'
			];
			const smokePageErrors: string[] = [];
			const smokeConsoleErrors: string[] = [];
			const smokeRelayRequests: string[] = [];
			sp.on('pageerror', (e) => smokePageErrors.push(String(e)));
			sp.on('console', (m) => { if (m.type() === 'error') smokeConsoleErrors.push(m.text()); });
			sp.on('request', (req) => {
				const u = req.url();
				if (u.includes('/api/remote') || u.includes('harness-relay')) smokeRelayRequests.push(`${req.method()} ${u}`);
			});
			for (const [w, h] of [[1440, 900], [768, 1024], [390, 844]] as const) {
				await sp.setViewportSize({ width: w, height: h });
				for (const r of smokeRoutes) {
					const peStart = smokePageErrors.length;
					const ceStart = smokeConsoleErrors.length;
					await sp.goto(`${baseUrl}${r}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
					await sp.locator('main h1, h1').first().waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
					await sp.waitForTimeout(120);
					const check = await sp.evaluate(() => {
						const h1 = document.querySelector('main h1, h1');
						const hr = h1?.getBoundingClientRect();
						const h1Visible = Boolean(h1 && hr && hr.width > 0 && hr.height > 0 && (h1.textContent ?? '').trim().length > 0);
						const mainLen = (document.querySelector('main')?.innerText ?? '').trim().length;
						return { h1Visible, mainLen };
					});
					if (!check.h1Visible || check.mainLen < 20) {
						smokeFailures.push(`${r} @${w}px: h1Visible=${check.h1Visible} mainLen=${check.mainLen}`);
					}
					if (smokePageErrors.length > peStart) {
						smokeFailures.push(`${r} @${w}px pageerror: ${smokePageErrors.slice(peStart).join('; ')}`);
					}
					if (smokeConsoleErrors.length > ceStart) {
						smokeFailures.push(`${r} @${w}px console.error: ${smokeConsoleErrors.slice(ceStart).join('; ')}`);
					}
				}
			}
			if (smokeRelayRequests.length > 0) {
				smokeFailures.push(`Sample mode contacted relay/remote (${smokeRelayRequests.length}): ${smokeRelayRequests.slice(0, 3).join(', ')}`);
			}
			report.fastSmoke = { ok: smokeFailures.length === 0, routesChecked: smokeRoutes.length * 3, relayRequests: smokeRelayRequests.length, failures: smokeFailures };
			if (smokeFailures.length > 0) {
				report.errors.push(`Fast pre-acceptance smoke gate FAILED (${smokeFailures.length}): ${smokeFailures.slice(0, 5).join(' | ')}`);
				writeFileSync(join(outDir, 'verify-report.json'), JSON.stringify(report, null, 2));
				await sCtx.close();
				return report;
			}
			await sCtx.close();
		} finally {
			await browser.close();
		}

		// 3. Run full v7 acceptance script + generate desktop/tablet/phone contact sheets automatically
		const picturesDir = join(outDir, 'pictures');
		const deployDocPath = join(outDir, 'DEPLOY.md');
		if (existsSync(deployDocPath)) {
			try {
				const out = execFileSync(
					'bun',
					[
						'run',
						join(ROOT, 'packages/hub/scripts/verify-v7-acceptance.ts'),
						baseUrl,
						'--deploy-doc',
						deployDocPath,
						'--pictures-dir',
						picturesDir,
						'--local-auth-mock',
						'--json'
					],
					{ cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
				);
				report.acceptance = JSON.parse(out);
			} catch (err: any) {
				const rawOut = String(err?.stdout ?? '');
				try {
					report.acceptance = JSON.parse(rawOut);
				} catch {
					report.errors.push(`verify-v7-acceptance failed: ${err instanceof Error ? err.message : String(err)}`);
				}
			}
		}

		// 4b. Capture open Chief of Staff chat screenshots (desktop 1440 + phone 390) in a clean subprocess
		if (ALLOWED_PAGES?.has('ChiefOfStaffWidget')) {
			const picturesDir = join(OUT_DIR, 'pictures');
			mkdirSync(picturesDir, { recursive: true });
			try {
				execFileSync(
					'bun',
					[
						'-e',
						`import { loadChromium } from ${JSON.stringify(join(ROOT, 'src/services/planning-collaboration/design-canvas-service/loadChromium.ts'))};
const chromium = await loadChromium(${JSON.stringify(ROOT)});
const browser = await chromium.launch({ headless: true });
try {
  for (const [label, w, h] of [["1440", 1440, 900], ["390", 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.route("**/api/auth/status", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ state: "authenticated", actor: { id: "actor-trial", name: "Sam Example", email: "sam@example.com" }, googleClientId: "trial-client-id" }) }));
    const p = await ctx.newPage();
    await p.goto(${JSON.stringify(`${baseUrl}/preview/home`)}, { waitUntil: "domcontentloaded", timeout: 15000 });
    await p.waitForTimeout(450);
    const btn = p.locator("#chief-btn").first();
    if ((await btn.count()) > 0 && (await btn.isVisible())) {
      await btn.click({ force: true });
      await p.waitForTimeout(300);
      await p.screenshot({ path: ${JSON.stringify(picturesDir)} + "/chief-chat-open-" + label + ".png", animations: "disabled" });
    }
    await ctx.close();
  }
} finally { await browser.close(); }`
					],
					{ cwd: ROOT, timeout: 45_000, stdio: 'ignore' }
				);
			} catch (err) {
				report.errors.push(`chief-chat-open capture failed: ${err instanceof Error ? err.message : String(err)}`);
			}
		}

		// 4. Run Sample-mode E2E interactions verifier (NeedsYouAnswer, Chief chat, Feedback: 0 write requests)
		const sampleScript = join(ROOT, 'packages/hub/scripts/verify-sample-interactions.ts');
		if (existsSync(sampleScript)) {
			try {
				const out = execFileSync('bun', ['run', sampleScript, baseUrl, '--local-auth-mock'], {
					cwd: ROOT,
					encoding: 'utf8',
					maxBuffer: 8 * 1024 * 1024
				});
				report.sampleInteractions = JSON.parse(out);
			} catch (err: any) {
				const rawOut = String(err?.stdout ?? '');
				try {
					report.sampleInteractions = JSON.parse(rawOut);
				} catch {
					report.errors.push(`verify-sample-interactions failed: ${err instanceof Error ? err.message : String(err)}`);
				}
			}
		}

		// 5. Run independent link crawl (direct GET on every rendered href = 200, middle-click, 41 factories, 0 writes)
		const crawlScript = join(ROOT, 'packages/hub/scripts/verify-v12-link-crawl.ts');
		if (existsSync(crawlScript)) {
			try {
				const out = execFileSync('bun', ['run', crawlScript, baseUrl, '--local-auth-mock'], {
					cwd: ROOT,
					encoding: 'utf8',
					maxBuffer: 8 * 1024 * 1024
				});
				report.linkCrawl = JSON.parse(out);
			} catch (err: any) {
				const rawOut = String(err?.stdout ?? '');
				try {
					report.linkCrawl = JSON.parse(rawOut);
				} catch {
					report.errors.push(`verify-v12-link-crawl failed: ${err instanceof Error ? err.message : String(err)}`);
				}
			}
		}
	} catch (err) {
		report.errors.push(err instanceof Error ? err.message : String(err));
	} finally {
		server.kill('SIGTERM');
	}
	writeFileSync(join(outDir, 'verify-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
	return report;
}

function diagnoseReceiptFailure(page: string, requireFullPass: boolean): string {
	const buildsRoot = join(ROOT, 'output/ember/opus/builds');
	const pinnedSub = PINNED_RECEIPTS.get(page);
	const expectedHash = EXPECTED_HASHES.get(page);
	if (!existsSync(buildsRoot)) return `${page}: builds directory missing (${buildsRoot})`;
	const dirs = pinnedSub
		? [join(buildsRoot, pinnedSub)]
		: readdirSync(buildsRoot)
				.flatMap((runDir) => [join(buildsRoot, runDir, page), join(buildsRoot, runDir, '_fallback_hydrogen', page)])
				.filter((d) => existsSync(d));
	if (dirs.length === 0) return `${page}: no build folder found (pin=${pinnedSub ?? 'auto'})`;
	const reasons: string[] = [];
	for (const d of dirs) {
		const paths = collectReceiptPathsUnder(d);
		if (paths.length === 0) {
			reasons.push(`no run-receipt.json under ${relative(ROOT, d)}`);
			continue;
		}
		for (const p of paths) {
			try {
				const r = parseVerifiedReceipt(page, p, pinnedSub?.split('/')[0] ?? 'scan', requireFullPass || Boolean(expectedHash));
				if (!r) reasons.push(`${relative(ROOT, p)}: status !== 'passed'`);
				else if (expectedHash && !r.codeSha256.toLowerCase().startsWith(expectedHash)) {
					reasons.push(`${relative(ROOT, p)}: hash ${r.codeSha256.slice(0, 10)} != expected ${expectedHash}`);
				}
			} catch (err) {
				reasons.push(`${relative(ROOT, p)}: ${err instanceof Error ? err.message : String(err)}`);
			}
		}
	}
	return `${page} (pin=${pinnedSub ?? 'auto'}, expected=${expectedHash ?? 'any'}): ${reasons.slice(0, 3).join(' | ') || 'no matching receipt'}`;
}

function listNeededForMb2(): void {
	const neededDirs = new Set<string>();
	const neededFiles = new Set<string>([
		'output/ember/opus/build-v13-live2-preview.ts',
		'output/ember/opus/component-prop-descriptions-v13.json',
		'output/ember/opus/accepted/v11.txt',
		'output/ember/opus/accepted/v12.txt',
		'output/ember/opus/accepted/v13.txt'
	]);
	const allParts = [
		'HubPagesShell',
		'PageHeading',
		...(ALLOWED_PAGES ? [...ALLOWED_PAGES] : PAGE_SPECS.map((s) => s.page))
	];
	const uniqueParts = [...new Set(allParts)];
	const missing: string[] = [];
	for (const part of uniqueParts) {
		const pinPath = join(ROOT, 'output/ember/opus/pins', `${part}.input.json`);
		if (existsSync(pinPath)) neededFiles.add(relative(ROOT, pinPath));
		try {
			const r = findNewestReceipt(part, part !== 'PageHeading');
			if (!r) {
				missing.push(diagnoseReceiptFailure(part, part !== 'PageHeading'));
				continue;
			}
			// Include the full <run>/<Page> root directory so sub-factories/TestFactory/live, sibling resume-*, and proof-artifacts/ are all copied together
			const relRec = relative(ROOT, r.receiptPath);
			const segs = relRec.split('/');
			const pageRoot = segs.slice(0, Math.min(6, segs.length - 1)).join('/');
			neededDirs.add(pageRoot);
		} catch (err) {
			missing.push(`${part}: ${err instanceof Error ? err.message : String(err)}`);
		}
	}
	console.log(JSON.stringify({ neededFiles: [...neededFiles].sort(), neededDirs: [...neededDirs].sort(), missing }, null, 2));
	if (missing.length > 0) process.exit(1);
}

// Old receipts validate their original inputs. Reapply only the reviewed direct changes
// from this exact commit after all receipt materialization, then record the new provenance.
function stageLive2Source(head: string) {
	const files = [
		'components/HubPagesShell.svelte', 'components/HubPagesShell.types.ts',
		'components/HubPagesShell.css', 'components/HubPagesShell.layout.css',
		'components/AskAnswerForm.svelte', 'pages/HubNeedsYouAnswerPage.svelte',
		'pages/HubNeedsYouAnswerPage.types.ts',
		'pages/HubHomePage.svelte', 'pages/HubHomePage.types.ts',
		'pages/HubRemindersPage.svelte', 'pages/HubRemindersPage.types.ts',
		'components/ChiefOfStaffWidget.svelte', 'components/ChiefOfStaffWidget.types.ts'
	].map((file) => {
		const path = 'packages/reports/src/built/' + file;
		const bytes = execFileSync('git', ['-C', ROOT, 'show', head + ':' + path]);
		const destination = join(WORKTREE_DIR, path);
		writeFileSync(destination, bytes);
		return { path, sha256: createHash('sha256').update(readFileSync(destination)).digest('hex') };
	});
	for (const file of ['HubTasksPage.svelte', 'AskCard.svelte', 'HubTasksPage.ts', 'HubTasksPage.types.ts']) {
		const path = 'output/HubTasksPage/' + file;
		files.push({ path, sha256: createHash('sha256').update(readFileSync(join(WORKTREE_DIR, path))).digest('hex') });
	}
	return { head, files, live: LIVE2_GREEN, mac: '11d4d0b7ec8', source: 'Astra direct edits over verified inputs' };
}

async function main() {
	if (process.argv.includes('--list-needed')) {
		listNeededForMb2();
		return;
	}
	if (process.argv.includes('--verify-only')) {
		const outNodeModules = join(OUT_DIR, 'node_modules');
		if (existsSync(join(ROOT, 'node_modules')) && !existsSync(outNodeModules)) {
			symlinkSync(join(ROOT, 'node_modules'), outNodeModules);
		}
		const cfOut = join(OUT_DIR, 'cloudflare');
		const prevGoodDir = '/Users/danielfugere/projects/harness-hub-preview/preview-artifacts/v6';
		const workerCheck = await verifyBuiltWorker(OUT_DIR, existsSync(prevGoodDir) ? prevGoodDir : undefined);
		const verifyReport = await verifyBuiltCloudflareLocally(cfOut, OUT_DIR, workerCheck);
		console.log('[v7] Verification report:', JSON.stringify(verifyReport, null, 2));
		if (!workerCheck.passed || (Array.isArray(verifyReport.errors) && verifyReport.errors.length > 0)) {
			process.exitCode = 1;
		}
		return;
	}
	console.log(`[v7] Mode: ${IS_TRIAL ? 'TRIAL' : 'REAL'} -> ${OUT_DIR}`);
	const requireFullPass = !IS_TRIAL;
	const preflightParts = [
		{ name: 'HubPagesShell', req: requireFullPass },
		{ name: 'PageHeading', req: false },
		...(ALLOWED_PAGES
			? [...ALLOWED_PAGES]
					.filter((p) => p !== 'HubPagesShell' && p !== 'PageHeading')
					.map((name) => ({ name, req: requireFullPass }))
			: [])
	];
	const receiptErrors: string[] = [];
	for (const item of preflightParts) {
		try {
			const r = findNewestReceipt(item.name, item.req);
			if (!r) receiptErrors.push(diagnoseReceiptFailure(item.name, item.req));
		} catch (err) {
			receiptErrors.push(`${item.name}: ${err instanceof Error ? err.message : String(err)}`);
		}
	}
	if (receiptErrors.length > 0) {
		throw new Error(`Missing or rejected receipts (${receiptErrors.length}):\n- ${receiptErrors.join('\n- ')}`);
	}
	const shell = findNewestReceipt('HubPagesShell', requireFullPass)!;
	const pageHeading = findNewestReceipt('PageHeading', false);

	const headSha = prepareWorktree();
	// Never accept a private note or screenshot through the legacy cloud endpoint.
	writeFileSync(join(WORKTREE_DIR, 'packages/hub/src/routes/api/feedback/+server.ts'),
		"export const POST = () => new Response(null, { status: 410, headers: { 'Cache-Control': 'no-store' } });");
	await stageExplorer(WORKTREE_DIR);
	ensurePageHeadingInWorktree(pageHeading);

	const hasSyncHubTables = false;

	const LIVE_DEVICE_PAGES = new Set(LIVE2_INSTALLED ? LIVE2_GREEN : []);
	const resolvedPages = PAGE_SPECS.map((spec) => {
		const permitted = !ALLOWED_PAGES || ALLOWED_PAGES.has(spec.page);
		const receipt = permitted ? findNewestReceipt(spec.page, requireFullPass) : null;
		const expectedHash = EXPECTED_HASHES.get(spec.page);
		if (expectedHash && receipt && !receiptMatchesExpectedHash(receipt, spec.page, expectedHash)) {
			throw new Error(
				`Accepted hash mismatch for ${spec.page}: expected prefix ${expectedHash}, got ${receipt.codeSha256.slice(0, 12)} (${receipt.receiptPath})`
			);
		}
		const bindings = readPlanBindings(spec.page, receipt);
		const hasUiLocal = bindings.uiLocalFields.length > 0;
		const ready = Boolean(permitted && receipt && !hasUiLocal);
		let entryImport: string | undefined;
		if (ready && receipt) {
			const entryRel = copyByteForByteFromReceipt(receipt);
			const routeDir = join(WORKTREE_DIR, 'packages/hub/src/routes/preview', spec.svelteDir);
			entryImport = svelteImportFromReports(entryRel, routeDir);
		}
		const isLive = LIVE_DEVICE_PAGES.has(spec.page) || spec.page.startsWith('Project');
		const dataMode: 'live' | 'sample' | 'coming-soon' = !ready
			? 'coming-soon'
			: isLive
				? 'live'
				: 'sample';
		return { spec, receipt, ready, dataMode, bindings, entryImport };
	});

	if (IS_REAL && !resolvedPages.some((p) => p.ready)) {
		throw new Error('Refusing --real: 0 pages have full passed receipts.');
	}

	const feedbackWidgetReceipt = null;
	const chiefWidgetReceipt =
		PINNED_RECEIPTS.has('ChiefOfStaffWidget') || ALLOWED_PAGES?.has('ChiefOfStaffWidget')
			? findNewestReceipt('ChiefOfStaffWidget', requireFullPass)
			: null;
	const stateFrameReceipt =
		PINNED_RECEIPTS.has('HubPageStateFrame') || ALLOWED_PAGES?.has('HubPageStateFrame')
			? findNewestReceipt('HubPageStateFrame', requireFullPass)
			: null;
	const actionButtonReceipt =
		PINNED_RECEIPTS.has('ActionButton') || ALLOWED_PAGES?.has('ActionButton')
			? findNewestReceipt('ActionButton', requireFullPass)
			: null;
	const statusPillReceipt =
		PINNED_RECEIPTS.has('StatusPill') || ALLOWED_PAGES?.has('StatusPill')
			? findNewestReceipt('StatusPill', requireFullPass)
			: null;
	const inlineNoticeReceipt =
		PINNED_RECEIPTS.has('InlineNotice') || ALLOWED_PAGES?.has('InlineNotice')
			? findNewestReceipt('InlineNotice', requireFullPass)
			: null;
	const previewDir = join(WORKTREE_DIR, 'packages/hub/src/routes/preview');

	// Refresh static part previews BEFORE reading partPreviewManifest.json so newly accepted builds (e.g. Projects 034008) are baked into routes
	const collectScript = join(ROOT, 'packages/hub/scripts/collect-part-previews.ts');
	if (existsSync(collectScript)) {
		execFileSync('bun', ['run', collectScript], { cwd: ROOT, stdio: 'inherit' });
	}
	// Populate Explorer sample data from REAL repo contracts & REAL accepted parts in this release (zero invented parts)
	const realFactoryCatalog = buildRealOperationFactoryCatalog(ROOT);
	const manifest = loadPartPreviewManifest();
	const realPageTiles = resolvedPages
		.filter((p) => p.ready)
		.map((p) => {
			const compName = p.receipt?.files.find((f) => f.path.includes('/pages/'))?.path.split('/').pop()?.replace(/\.svelte$/, '') ?? p.spec.page;
			return {
				id: compName,
				name: compName,
				title: p.spec.label,
				kind: 'page',
				summary: `${p.spec.label} page (${p.spec.route}).`,
				preview: manifest[compName] ?? manifest[p.spec.page] ?? null
			};
		});
	const compNameSet = new Set<string>(['HubPagesShell', 'PageHeading']);
	for (const p of resolvedPages) {
		if (!p.ready || !p.receipt) continue;
		for (const f of p.receipt.files) {
			if (f.path.includes('/components/') && f.path.endsWith('.svelte')) {
				compNameSet.add(f.path.split('/').pop()!.replace(/\.svelte$/, ''));
			}
		}
	}
	const realComponentTiles = [...compNameSet].sort().map((name) => ({
		id: name,
		name,
		title: toPlainWords(name),
		kind: 'component',
		summary: `${toPlainWords(name)} UI component.`,
		preview: manifest[name] ?? null
	}));
	for (const p of resolvedPages) {
		if (!p.ready) continue;
		const orderedFactories = [...realFactoryCatalog.hubOperations, ...realFactoryCatalog.buildPipeline];
		const factoryTilesWithPreviews = orderedFactories.map((f) => ({
			...f,
			plainSummary: f.summary,
			stepNames: (f.steps ?? []).map((s: any) => toPlainWords(String(s.id ?? s.name ?? ''))),
			projectName: 'Reports Portal',
			...(manifest[f.id] ? { preview: manifest[f.id] } : {})
		}));
		if (p.spec.page === 'ProjectFactories') {
			p.bindings.populatedProps = {
				...p.bindings.populatedProps,
				projectName: 'Reports Portal',
				factories: factoryTilesWithPreviews,
				parts2: factoryTilesWithPreviews,
				hubOperationsCount: realFactoryCatalog.hubOperations.length,
				buildPipelineCount: realFactoryCatalog.buildPipeline.length
			};
		} else if (p.spec.page === 'ProjectPages') {
			p.bindings.populatedProps = {
				...p.bindings.populatedProps,
				projectName: 'Reports Portal',
				parts2: realPageTiles.map((t) => ({ ...t, projectName: 'Reports Portal' }))
			};
		} else if (p.spec.page === 'ProjectComponents') {
			p.bindings.populatedProps = {
				...p.bindings.populatedProps,
				projectName: 'Reports Portal',
				parts2: realComponentTiles.map((t) => ({ ...t, projectName: 'Reports Portal' }))
			};
		} else if (p.spec.page === 'ProjectParts' && p.bindings.populatedProps.overview) {
			p.bindings.populatedProps = {
				...p.bindings.populatedProps,
				projectName: 'Reports Portal',
				overview: {
					...p.bindings.populatedProps.overview,
					projectId: 'reports-portal',
					projectName: 'Reports Portal',
					counts: {
						pages: realPageTiles.length,
						components: realComponentTiles.length,
						factories: factoryTilesWithPreviews.length
					},
					pageCount: realPageTiles.length,
					componentCount: realComponentTiles.length,
					factoryCount: factoryTilesWithPreviews.length,
					changedParts: [
						...realPageTiles.slice(0, 4).map((t) => ({ ...t, category: 'pages', projectName: 'Reports Portal' })),
						...realComponentTiles.slice(0, 4).map((t) => ({ ...t, category: 'components', projectName: 'Reports Portal' })),
						...factoryTilesWithPreviews.slice(0, 4).map((t) => ({ ...t, category: 'factories', projectName: 'Reports Portal' }))
					]
				}
			};
		} else if (p.spec.page === 'ProjectPageDetail') {
			const galleryOutDir = join(ROOT, 'packages/hub/static/part-previews/gallery');
			const enrichedPages = await Promise.all(
				resolvedPages
					.filter((rp) => rp.ready && rp.receipt)
					.map(async (rp) => {
						const compName = rp.receipt!.files.find((f) => f.path.includes('/pages/'))?.path.split('/').pop()?.replace(/\.svelte$/, '') ?? rp.spec.page;
						const contract = readV13PartContractFromPin(ROOT, rp.spec.page);
						const { gallery: rawGallery } = await buildV13PartGallery({
							receiptPath: rp.receipt!.receiptPath,
							partName: compName,
							buildId: `${rp.receipt!.runTime}:${rp.receipt!.codeSha256.slice(0, 12)}`,
							releaseLabel: RELEASE_TAG,
							declaredStates: contract.states,
							outGalleryDir: galleryOutDir
						});
						const { gallery, missingStates } = shapeV13Gallery(rawGallery);
						return {
							id: compName,
							name: compName,
							title: rp.spec.label,
							kind: 'page',
							route: `/preview${rp.spec.route}`,
							projectName: 'Reports Portal',
							summary: `${rp.spec.label} page (${rp.spec.route}).`,
							composition: contract.composition,
							inputs: contract.inputs,
							outputs: contract.outputs,
							errors: contract.errors,
							contract: { inputs: contract.inputs, outputs: contract.outputs, errors: contract.errors },
							states: contract.states,
							preview: toV13DetailPreview(manifest[compName] ?? manifest[rp.spec.page] ?? null),
							gallery,
							missingStates
						};
					})
			);
			const pageDataErrors = validateV13DetailData({ pages: enrichedPages });
			if (pageDataErrors.length > 0) {
				throw new Error(`ProjectPageDetail data gate FAILED:\n${pageDataErrors.slice(0, 10).join('\n')}`);
			}
			const byId = Object.fromEntries(enrichedPages.map((t) => [t.id, t]));
			p.bindings.populatedProps = { ...p.bindings.populatedProps, projectName: 'Reports Portal', part: enrichedPages[0] ?? p.bindings.populatedProps.part, __samplePartsById: byId };
		} else if (p.spec.page === 'ProjectComponentDetail') {
			const galleryOutDir = join(ROOT, 'packages/hub/static/part-previews/gallery');
			const shellRec = typeof shell !== 'undefined' ? shell : findNewestReceipt('HubPagesShell', false);
			const headingRec = typeof pageHeading !== 'undefined' ? pageHeading : findNewestReceipt('PageHeading', false);
			const allReceipts: Array<{ pageKey: string; receipt: ReceiptInfo }> = [
				...(shellRec ? [{ pageKey: 'HubPagesShell', receipt: shellRec }] : []),
				...(headingRec ? [{ pageKey: 'PageHeading', receipt: headingRec }] : []),
				...resolvedPages.filter((rp) => rp.ready && rp.receipt).map((rp) => ({ pageKey: rp.spec.page, receipt: rp.receipt! }))
			];
			const enrichedComps = await Promise.all(
				realComponentTiles.map(async (t) => {
					const owner = allReceipts.find(
						(entry) =>
							entry.pageKey === t.name ||
							entry.receipt.files.some((f) => f.path.endsWith(`/${t.name}.svelte`))
					);
					const pinContract = readV13PartContractFromPin(ROOT, owner?.pageKey ?? t.name);
					const tsContract = owner
						? parseComponentContractFromReceipt(owner.receipt.files, t.name, ROOT)
						: { inputs: [], outputs: [], undescribedCount: 0 };
					const { gallery: rawGallery } = owner
						? await buildV13PartGallery({
								receiptPath: owner.receipt.receiptPath,
								partName: t.name,
								buildId: `${owner.receipt.runTime}:${owner.receipt.codeSha256.slice(0, 12)}`,
								releaseLabel: RELEASE_TAG,
								declaredStates: pinContract.states,
								outGalleryDir: galleryOutDir,
								componentGalleryClips: manifest[t.name]?.galleryClips
							})
						: { gallery: [] };
					const { gallery, missingStates } = shapeV13Gallery(rawGallery);
					const detailPreview = toV13DetailPreview(t.preview);
					return {
						...t,
						preview: detailPreview,
						projectName: 'Reports Portal',
						responsibility: t.summary,
						inputs: applyComponentPropDescriptions(t.name, tsContract.inputs.length ? tsContract.inputs : pinContract.inputs),
						outputs: applyComponentPropDescriptions(t.name, tsContract.outputs.length ? tsContract.outputs : pinContract.outputs),
						errors: pinContract.errors,
						states: pinContract.states,
						screenshots: { design: gallery, missingStates, recorded: detailPreview },
						gallery,
						missingStates
					};
				})
			);
			const compDataErrors = validateV13DetailData({ components: enrichedComps });
			if (compDataErrors.length > 0) {
				throw new Error(`ProjectComponentDetail data gate FAILED:\n${compDataErrors.slice(0, 10).join('\n')}`);
			}
			const byId = Object.fromEntries(enrichedComps.map((t) => [t.id, t]));
			p.bindings.populatedProps = { ...p.bindings.populatedProps, projectName: 'Reports Portal', part: enrichedComps[0] ?? p.bindings.populatedProps.part, __samplePartsById: byId };
		} else if (p.spec.page === 'ProjectFactoryDetail') {
			const { details } = buildV13FactoryDetails(ROOT, manifest);
			await materializeV13FactorySheetPreviews(ROOT, details, join(ROOT, 'packages/hub/static/part-previews/detail'));
			const factoryDataErrors = validateV13DetailData({ factories: details });
			if (factoryDataErrors.length > 0) {
				throw new Error(`ProjectFactoryDetail data gate FAILED:\n${factoryDataErrors.slice(0, 10).join('\n')}`);
			}
			const byId = Object.fromEntries(details.map((t) => [t.id, t]));
			p.bindings.populatedProps = { ...p.bindings.populatedProps, projectName: 'Reports Portal', part: details[0] ?? p.bindings.populatedProps.part, __samplePartsById: byId };
		} else if (p.spec.page === 'Projects' && Array.isArray(p.bindings.populatedProps.projects) && p.bindings.populatedProps.projects.length > 0) {
			const [first, ...rest] = p.bindings.populatedProps.projects;
			const projPreviews = [
				manifest['HubHomePage'] ?? manifest['Home'] ?? null,
				manifest['HubTasksPage'] ?? manifest['Tasks'] ?? null,
				manifest['HubProjectsPage'] ?? manifest['Projects'] ?? null,
				manifest['HubPlansPage'] ?? manifest['Plans'] ?? null
			].filter(Boolean);
			p.bindings.populatedProps = {
				...p.bindings.populatedProps,
				projects: [
					{
						...first,
						id: 'reports-portal',
						name: 'Reports Portal',
						sourceRepository: 'acme/reports-portal',
						repository: 'acme/reports-portal',
						collaborationCommit: '4f9c2a1e',
						commit: '4f9c2a1e',
						ownerId: 'sam-example',
						owner: 'sam-example',
						role: 'owner',
						...(projPreviews[0] ? { preview: projPreviews[0] } : {})
					},
					...rest.map((proj: any, idx: number) => ({
						...proj,
						...(projPreviews[(idx + 1) % Math.max(1, projPreviews.length)]
							? { preview: projPreviews[(idx + 1) % projPreviews.length] }
							: {})
					}))
				]
			};
		}
	}

	// Align shared sample world across Home, NeedsYouList/Answer, Tasks/TaskDetail, and Agents
	const needsListPage = resolvedPages.find((p) => p.spec.page === 'NeedsYouList' && p.ready);
	const needsAnswerPage = resolvedPages.find((p) => p.spec.page === 'NeedsYouAnswer' && p.ready);
	const tasksPage = resolvedPages.find((p) => p.spec.page === 'Tasks' && p.ready);
	const taskDetailPage = resolvedPages.find((p) => p.spec.page === 'TaskDetail' && p.ready);
	const agentsPage = resolvedPages.find((p) => p.spec.page === 'Agents' && p.ready);
	const homePage = resolvedPages.find((p) => p.spec.page === 'Home' && p.ready);

	const sharedAsks: any[] = Array.isArray(needsListPage?.bindings.populatedProps.asks)
		? needsListPage!.bindings.populatedProps.asks.map((a: any, idx: number) => ({
				...a,
				id: a.id ?? `ask-${idx + 1}`,
				itemId: a.itemId ?? a.id ?? `ask-${idx + 1}`,
				confirm:
					idx === 0
						? { kind: 'deploy', summary: 'Approve this release plan for preview deployment.' }
						: null,
				options:
					Array.isArray(a.options) && a.options.length >= 2
						? a.options
						: [
								{ index: 1, label: a.recommendedLabel ?? 'Approve the plan', effect: a.recommendedEffect ?? 'Proceed with the planned scope.', recommended: true },
								{ index: 2, label: 'Request changes', effect: 'Hold until changes are reviewed.', recommended: false }
							]
			}))
		: [];
	if (needsListPage && sharedAsks.length) {
		needsListPage.bindings.populatedProps.asks = sharedAsks;
	}
	if (needsAnswerPage && sharedAsks.length) {
		const asksById = Object.fromEntries(sharedAsks.map((a) => [String(a.itemId ?? a.id), a]));
		needsAnswerPage.bindings.populatedProps = {
			...needsAnswerPage.bindings.populatedProps,
			ask: sharedAsks[0],
			__sampleAsksById: asksById
		};
	}

	const rawTasks: any[] = Array.isArray(tasksPage?.bindings.populatedProps.tasks) ? [...tasksPage!.bindings.populatedProps.tasks] : [];
	if (rawTasks.length && !rawTasks.some((t) => String(t?.status ?? '').toLowerCase() === 'blocked')) {
		rawTasks.push({
			id: 'task-blocked-1',
			title: 'Unblock staging origin review',
			status: 'blocked',
			project: 'Reports Portal',
			assignedAgent: 'Sam Example',
			updatedAt: '2026-12-13T10:00:00.000Z'
		});
	}
	if (tasksPage && rawTasks.length) {
		tasksPage.bindings.populatedProps.tasks = rawTasks;
	}
	if (taskDetailPage && rawTasks.length) {
		const sampleWork = [
			'Checking route links, sign-in headers, and release checklist items.',
			'Gathering weekly delivery metrics and formatting summary highlights.',
			'Confirming staging origin override and preview cookie boundaries.'
		];
		const sampleNotes = [
			'Verified preview routing and sign-in checks; waiting on final release sign-off.',
			'Drafted summary metrics and attached updated screenshots for review.',
			'Staging origin override confirmed on preview host; ready to unblock once verified.'
		];
		const sampleStartedIso = [
			'2026-12-13T09:00:00.000Z',
			'2026-12-13T10:30:00.000Z',
			'2026-12-13T11:15:00.000Z'
		];
		const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
		const tasksById = Object.fromEntries(
			rawTasks.map((t, idx) => {
				const taskTitle = String(t.title ?? `Task ${idx + 1}`);
				const agentName = t.assignedAgent ?? t.agent ?? 'Sam Example';
				const rawStarted = String(t.startedAt ?? t.updatedAt ?? '');
				const startedIso = ISO_RE.test(rawStarted) ? rawStarted : sampleStartedIso[idx % sampleStartedIso.length];
				const workText =
					t.currentWork && t.currentWork !== taskTitle
						? String(t.currentWork)
						: sampleWork[idx % sampleWork.length];
				const noteText =
					(typeof t.latestNote === 'string' ? t.latestNote : t.latestNote?.text) ??
					sampleNotes[idx % sampleNotes.length];
				return [
					String(t.id),
					{
						title: taskTitle,
						currentWork: workText,
						agent: agentName,
						project: t.project ?? 'Reports Portal',
						status: t.status ?? 'open',
						startedAt: startedIso,
						latestNote: {
							text: noteText,
							author: agentName,
							time: startedIso
						}
					}
				];
			})
		);
		taskDetailPage.bindings.populatedProps = {
			...taskDetailPage.bindings.populatedProps,
			...Object.values(tasksById)[0],
			__sampleTasksById: tasksById
		};
	}

	if (homePage && homePage.bindings.populatedProps.overview && typeof homePage.bindings.populatedProps.overview === 'object') {
		const blockedCount = rawTasks.filter((t) => String(t?.status ?? '').toLowerCase() === 'blocked').length;
		const activeCount = rawTasks.filter((t) => String(t?.status ?? '').toLowerCase() !== 'blocked').length;
		const agentsCount = Array.isArray(agentsPage?.bindings.populatedProps.agents) ? agentsPage!.bindings.populatedProps.agents.length : 2;
		homePage.bindings.populatedProps.overview = {
			...homePage.bindings.populatedProps.overview,
			needsYouCount: sharedAsks.length || 2,
			blockedTasksCount: blockedCount || 1,
			activeTasksCount: activeCount || 2,
			activeAgentsCount: agentsCount
		};
		homePage.bindings.populatedProps.computers = [
			{ id: 'comp-1', hostId: 'comp-1', name: 'Studio Mac', online: true, status: 'online' },
			{ id: 'comp-2', hostId: 'comp-2', name: 'Build Mini', online: true, status: 'online' }
		];
		homePage.bindings.populatedProps.quota = [
			{ id: 'sub-claude', provider: 'Claude', limits: [{ label: 'Session', remainingPercent: 71 }] }
		];
	}
	console.log(
		`[v7] Explorer real catalog: ${realPageTiles.length} pages, ${realComponentTiles.length} components, ${realFactoryCatalog.factories.length} one-operation factories (${realFactoryCatalog.excluded.length} excluded from ${realFactoryCatalog.totalScanned} designs/factories)`
	);
	const shellModules: { chiefWidgetImport?: string; stateFrameImport?: string; inlineNoticeImport?: string } = {};
	if (actionButtonReceipt) {
		copyByteForByteFromReceipt(actionButtonReceipt);
	}
	if (statusPillReceipt) {
		copyByteForByteFromReceipt(statusPillReceipt);
	}
	if (inlineNoticeReceipt) {
		shellModules.inlineNoticeImport = svelteImportFromReports(copyByteForByteFromReceipt(inlineNoticeReceipt), previewDir);
	}

	if (chiefWidgetReceipt) {
		shellModules.chiefWidgetImport = svelteImportFromReports(copyByteForByteFromReceipt(chiefWidgetReceipt), previewDir);
	}
	if (stateFrameReceipt) {
		shellModules.stateFrameImport = svelteImportFromReports(copyByteForByteFromReceipt(stateFrameReceipt), previewDir);
	}

	await generatePreviewRoutes(shell, resolvedPages, shellModules);
	const manifestLive2 = stageLive2Source(headSha);
	manifestLive2.files.push(...stageDetails(WORKTREE_DIR));

	// Verify and copy static part previews generated from ROOT into WORKTREE_DIR
	if (existsSync(collectScript)) {
		const requiredParts = [
			...realPageTiles.map((p) => p.name),
			...realComponentTiles.map((c) => c.name)
		].filter((n) => manifest[n]);
		if (requiredParts.length > 0) {
			execFileSync(
				'bun',
				['run', collectScript, '--check', '--require-parts', requiredParts.join(',')],
				{ cwd: ROOT, stdio: 'inherit' }
			);
		}
	}
	const staticPreviewsSrc = join(ROOT, 'packages/hub/static/part-previews');
	if (existsSync(staticPreviewsSrc)) {
		cpSync(staticPreviewsSrc, join(WORKTREE_DIR, 'packages/hub/static/part-previews'), { recursive: true });
	}

	console.log('[v7] Running real SvelteKit Cloudflare build in worktree...');
	execFileSync('bun', ['run', '--cwd', 'packages/hub', 'build'], {
		cwd: WORKTREE_DIR,
		env: feedbackBuildEnv(),
		stdio: 'inherit'
	});

	const builtKit = join(WORKTREE_DIR, 'packages/hub/.svelte-kit');
	const builtCf = join(builtKit, 'cloudflare');
	if (!existsSync(builtCf)) {
		throw new Error(`Missing Cloudflare build output at ${builtCf}`);
	}

	if (existsSync(OUT_DIR)) throw new Error('Choose a new, empty candidate path');
	mkdirSync(OUT_DIR, { recursive: true });
	if (OUT_DIR.endsWith('-candidate')) {
		writeFileSync(join(OUT_DIR, 'NOT_RELEASED'), 'Candidate build — not released until coordinator approves and renames.\n', 'utf8');
	}
	for (const sibling of ['cloudflare', 'cloudflare-tmp', 'output']) {
		const src = join(builtKit, sibling);
		if (existsSync(src)) {
			cpSync(src, join(OUT_DIR, sibling), { recursive: true });
		}
	}
	// Ensure OUT_DIR/output/server/index.js can resolve @sveltejs/kit regardless of where --out lives (not included in build.tgz).
	const outNodeModules = join(OUT_DIR, 'node_modules');
	if (existsSync(join(ROOT, 'node_modules')) && !existsSync(outNodeModules)) {
		symlinkSync(join(ROOT, 'node_modules'), outNodeModules);
	}
	const cfOut = join(OUT_DIR, 'cloudflare');

	// Mandatory built-worker regression gate BEFORE DEPLOY.md is written
	console.log('[v7] Running built-worker staging origin + referrer regression gate...');
	const relNumMatch = /(?:^|\/|-)(?:rehearsal-)?v(\d+)(?:\.\d+)?(?:-(?:rc|live)\d+)?(?:-trial|-candidate)?$/.exec(OUT_DIR);
	const prevGoodDir =
		relNumMatch && Number(relNumMatch[1]) >= 13
			? '/Users/danielfugere/projects/harness-hub-preview/preview-artifacts/v12.2'
			: relNumMatch && Number(relNumMatch[1]) >= 12
				? '/Users/danielfugere/projects/harness-hub-preview/preview-artifacts/v11'
				: relNumMatch && Number(relNumMatch[1]) >= 11
					? '/Users/danielfugere/projects/harness-hub-preview/preview-artifacts/v10'
					: '/Users/danielfugere/projects/harness-hub-preview/preview-artifacts/v6';
	const workerCheck = await verifyBuiltWorker(OUT_DIR, existsSync(prevGoodDir) ? prevGoodDir : undefined);
	if (!workerCheck.passed) {
		throw new Error(`Built-worker regression gate FAILED (DEPLOY.md NOT written):\n${workerCheck.failures.join('\n')}`);
	}
	console.log('[v7] Built-worker gate PASSED:', JSON.stringify(workerCheck.checks));
	const INTENTIONALLY_RETIRED_ROUTES = new Set(['/api/sync/hub-tables']);
	const unexpectedRemovedRoutes = workerCheck.removedFromPreviousGood.removedRoutes.filter(
		(r) => !INTENTIONALLY_RETIRED_ROUTES.has(r)
	);
	if (unexpectedRemovedRoutes.length || workerCheck.removedFromPreviousGood.removedShellFeatures.length) {
		console.log('[v7] Removed vs previous good:', JSON.stringify(workerCheck.removedFromPreviousGood));
		if (relNumMatch && Number(relNumMatch[1]) >= 11) {
			throw new Error(
				`Refusing v${relNumMatch[1]}: removed routes/features vs v10 are forbidden: ${JSON.stringify({ ...workerCheck.removedFromPreviousGood, removedRoutes: unexpectedRemovedRoutes })}`
			);
		}
	}

	if (process.argv.includes('--proof-only')) return;
	const tgzPath = join(OUT_DIR, 'build.tgz');
	execFileSync('tar', ['-czf', tgzPath, '-C', OUT_DIR, 'cloudflare', 'cloudflare-tmp', 'output'], { stdio: 'inherit' });
	const tarSha = createHash('sha256').update(readFileSync(tgzPath)).digest('hex');

	writeFileSync(join(OUT_DIR, 'live2-source.json'), JSON.stringify({ ...manifestLive2, tarSha }, null, 2));
	const deployMd = generateDeployMd(shell, pageHeading, chiefWidgetReceipt, feedbackWidgetReceipt, resolvedPages, headSha, tarSha, {
		actionButton: actionButtonReceipt,
		statusPill: statusPillReceipt,
		inlineNotice: inlineNoticeReceipt
	});
	writeFileSync(join(OUT_DIR, 'DEPLOY.md'), deployMd, 'utf8');

	// Fail if any removed route or shell feature vs previous good preview (v6) is not documented in DEPLOY.md Known faults
	const knownFaultsSection = deployMd.split('## Known faults')[1]?.split('## Preflight')[0] ?? '';
	const undocumentedRemovals = [
		...unexpectedRemovedRoutes.filter((r) => !knownFaultsSection.includes(r)),
		...workerCheck.removedFromPreviousGood.removedShellFeatures.filter((f) => {
			const token = f.split(' ')[0];
			return token && !knownFaultsSection.includes(token);
		})
	];
	if (undocumentedRemovals.length > 0) {
		throw new Error(
			`Removed routes/features vs previous good preview are NOT listed in DEPLOY.md Known faults: ${undocumentedRemovals.join(', ')}`
		);
	}

	if (process.argv.includes('--build-only')) {
		console.log('Candidate browser proof required before --verify-only', tarSha);
		return;
	}
	console.log('[v7] Running local headless verification on built Cloudflare bundle...');
	const verifyReport = await verifyBuiltCloudflareLocally(cfOut, OUT_DIR, workerCheck);
	console.log('[v7] Verification report:', JSON.stringify(verifyReport, null, 2));

	// Append Verification gate rows + complete pictures/ inventory to DEPLOY.md
	const picDir = join(OUT_DIR, 'pictures');
	const picFiles = existsSync(picDir) ? readdirSync(picDir).sort() : [];
	const signedOutOk =
		Array.isArray(verifyReport.viewports) &&
		verifyReport.viewports.length === 3 &&
		verifyReport.viewports.every((v: any) => v.hasLoginPanel && v.hasGoogleButton && !v.hasForbiddenError && v.pageErrors?.length === 0);
	const gateRows = [
		`| retiredPaths (cloudflare/ scan) | ${verifyReport.retiredPaths?.ok ? 'PASS' : 'FAIL'} | files=${verifyReport.retiredPaths?.filesScanned ?? 0}, hits=${verifyReport.retiredPaths?.hits?.length ?? 0} |`,
		`| fastSmoke (h1+main+0 errors @3 sizes) | ${verifyReport.fastSmoke?.ok ? 'PASS' : 'FAIL'} | checked=${verifyReport.fastSmoke?.routesChecked ?? 0}, failures=${verifyReport.fastSmoke?.failures?.length ?? 0} |`,
		`| workerCheck (--compare ${prevGoodDir.split('/').pop()}) | ${workerCheck.passed ? 'PASS' : 'FAIL'} | sameOrigin=${workerCheck.checks.sameOriginStatus}, foreign=${workerCheck.checks.foreignOriginStatus}, missing=${workerCheck.checks.missingOriginStatus}, prod=${workerCheck.checks.prodNoOverrideStatus}, removedRoutes=${workerCheck.removedFromPreviousGood.removedRoutes.length}, removedShell=${workerCheck.removedFromPreviousGood.removedShellFeatures.length} |`,
		`| signed-out (1440/768/390) | ${signedOutOk ? 'PASS' : 'FAIL'} | ${verifyReport.viewports?.length ?? 0} viewports, errors=${verifyReport.errors?.length ?? 0} |`,
		`| acceptance (verify-v7-acceptance) | ${verifyReport.acceptance?.passed ? 'PASS' : 'FAIL'} | failures=${verifyReport.acceptance?.failureCount ?? 'n/a'} |`,
		`| sampleInteractions (verify-sample-interactions) | ${verifyReport.sampleInteractions?.totalWriteRequests === 0 ? (verifyReport.sampleInteractions?.ok ? 'PASS' : 'PARTIAL') : 'FAIL'} | writes=${verifyReport.sampleInteractions?.totalWriteRequests ?? 'n/a'}; ${(verifyReport.sampleInteractions?.flows ?? []).map((f: any) => `${f.flow}=${f.ok ? 'PASS' : 'FAIL'}`).join(', ')} |`,
		verifyReport.linkCrawl
			? `| linkCrawl (verify-v12-link-crawl) | ${verifyReport.linkCrawl.ok ? 'PASS' : 'FAIL'} | routes=${verifyReport.linkCrawl.routesVisited}, factories=${verifyReport.linkCrawl.factoryTilesVisited}, directGet=${verifyReport.linkCrawl.directGetChecked}, middleClick=${verifyReport.linkCrawl.middleClickOk}, writes=${verifyReport.linkCrawl.writeRequests?.length ?? 0}, faults=${verifyReport.linkCrawl.faults?.length ?? 0} |`
			: null
	]
		.filter(Boolean)
		.join('\n');
	const verificationSection = `\n## Verification & Pictures\n\n- **\`cloudflare/\` tree sha256:** \`${verifyReport.cloudflareSha256 ?? 'unknown'}\`\n\n| Gate | Result | Details |\n| --- | --- | --- |\n${gateRows}\n\n### Files in \`pictures/\` (${picFiles.length})\n\n${picFiles.map((f) => `- \`pictures/${f}\``).join('\n')}\n`;
	writeFileSync(join(OUT_DIR, 'DEPLOY.md'), deployMd + verificationSection, 'utf8');

	if (Array.isArray(verifyReport.errors) && verifyReport.errors.length > 0) {
		throw new Error(`Signed-out/local verification failed:\n${verifyReport.errors.join('\n')}`);
	}
}

await main();
