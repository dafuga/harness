import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkGit } from '../checkGit';
import { buildPreview, uiTreeHash } from '../checkUnitBuild';
import { readActivePoolRecord } from '../checkUnitPoolRegistry';
import type { LocalChannelState } from '../checkUnitPoolState.types';
import type { UnitJob } from '../checkUnitProtocol.types';
import { unitThread } from '../checkUnitThread';

const drawn = /^packages\/(?:hub|reports)\/src\/[\w./-]+\.(?:svelte|css)$/;

/** Only components and styles differ, which the live server shows without a restart. */
export function onlyDrawnFiles(root: string, from: string, to: string) {
	const changed = checkGit(root, ['diff', '--name-only', '-z', '--no-renames', from, to]);
	const files = changed.split('\0').filter(Boolean);
	return files.length > 0 && files.every((file) => drawn.test(file));
}

/** A test thread that starts again when the files it has loaded are old. */
export function threadSlot(root: string, start = unitThread) {
	let thread = start(root);
	return {
		run: (names: string[]) => thread.run(names),
		ready: () => thread.ready(),
		close: () => thread.close(),
		get pid() {
			return thread.pid;
		},
		restart: () => {
			thread.close();
			thread = start(root);
		}
	};
}

/** Move a running pool to the commit now checked out. False: only a restart can show it. */
export async function moveTo(
	root: string,
	state: LocalChannelState,
	next: { pin: string; tree?: string; trial: boolean; needPreview: boolean },
	restartThread: () => void,
	preview = buildPreview
) {
	const head = checkGit(root, ['rev-parse', 'HEAD']).trim();
	const tree = checkGit(root, ['rev-parse', 'HEAD^{tree}']).trim();
	if (head !== next.pin && tree !== next.tree) return false;
	if (!next.trial && checkGit(root, ['status', '--porcelain'])) return false;
	if (tree !== state.tree) {
		// Loaded modules stay in memory, so any other change needs a restart.
		if (!state.liveDev || !onlyDrawnFiles(root, state.tree, tree)) return false;
		if (next.needPreview) await preview(root);
		restartThread();
		state.tree = tree;
		state.uiTree = uiTreeHash(root, head);
	}
	state.pin = next.pin;
	return true;
}

/** The components a design run draws on their own. Undefined: the run needs every preview. */
export function previewParts(pending: UnitJob[], design: boolean | undefined) {
	if (!design) return undefined;
	const alone = pending.flatMap(({ shot }) => (shot?.kind === 'component' ? [shot.part] : []));
	return [...new Set(alone)].sort();
}

async function buildParts(root: string, parts: readonly string[]) {
	const code = await new Promise<number | null>((done, reject) => {
		const worker = spawn(
			'bun',
			['x', '--no-install', 'vite', 'build', '--config', 'tests/units/preview.config.ts'],
			{
				cwd: resolve(root, 'packages/hub'),
				stdio: 'inherit',
				env: { ...process.env, CI: '1', HUB_PREVIEW_PARTS: parts.join(',') }
			}
		);
		worker.once('error', reject);
		worker.once('close', done);
	});
	if (code) throw Error('Hub preview build failed');
}

let previewMs = 0;

/** Time spent on previews since the last call, so a run can tell it from its pictures. */
export function takePreviewMs() {
	const spent = previewMs;
	previewMs = 0;
	return spent;
}

/** The checkout whose previews the pool reads: this one, or that of a shared pool. */
export function poolRoot(root: string, socket: string) {
	return existsSync(socket) ? root : (readActivePoolRecord()?.root ?? root);
}

/** Make the previews of these parts fit the checkout. Building all of them takes far longer. */
export async function showPreviews(
	root: string,
	parts: readonly string[] | undefined,
	build = { all: buildPreview, parts: buildParts }
) {
	if (!parts) return build.all(root);
	if (!parts.length) return;
	const cache = resolve(root, 'packages/hub/.cache');
	const stamp = resolve(cache, 'unit-preview-build');
	const key = uiTreeHash(root);
	const [built, names] = existsSync(stamp) ? readFileSync(stamp, 'utf8').split(' ') : [];
	const drawnNow = built === key && existsSync(resolve(cache, 'unit-preview/preview.js'));
	const have = names?.split(',') ?? [];
	if (drawnNow && (!names || parts.every((part) => have.includes(part)))) return;
	const wanted = [...new Set([...(drawnNow ? have : []), ...parts])].sort();
	mkdirSync(cache, { recursive: true });
	writeFileSync(stamp, '');
	await build.parts(root, wanted);
	writeFileSync(stamp, key + ' ' + wanted.join(','));
}

export async function timedPreviews(root: string, parts: readonly string[] | undefined) {
	const started = performance.now();
	try {
		await showPreviews(root, parts);
	} finally {
		previewMs += performance.now() - started;
	}
}
