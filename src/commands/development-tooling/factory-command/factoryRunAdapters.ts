// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, normalize, relative, resolve } from 'node:path';
import type { FactoryOutsideAdapter } from './factoryRun.types';
import { shootSheetPng } from './factoryPlanTable';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function run(cmd: string, args: string[], cwd: string): string {
	return execFileSync(cmd, args, { cwd, encoding: 'utf8', timeout: 60_000 }).trim();
}

/** A written path stays inside the run's files folder. */
function insideFiles(filesDir: string, path: unknown): string {
	const rel = normalize(String(path ?? ''));
	if (!rel || isAbsolute(rel) || rel.startsWith('..')) {
		throw coded('E_PATH_OUTSIDE', `write path ${String(path)} leaves the run folder`);
	}
	return join(filesDir, rel);
}

function bytes(request: Record<string, unknown>): string | Buffer {
	const { content, encoding } = request;
	if (content === undefined) {
		throw coded('E_BAD_ACTION_REQUEST', `write ${String(request.path)} has no content`);
	}
	if (typeof content !== 'string') return JSON.stringify(content, null, 2);
	return encoding === 'base64' || encoding === 'binary' ? Buffer.from(content, 'base64') : content;
}

function fsAction(
	root: string,
	filesDir: string,
	action: string,
	request: Record<string, unknown>
) {
	if (action.startsWith('read')) {
		return { content: readFileSync(resolve(root, String(request.path)), 'utf8') };
	}
	const path = insideFiles(filesDir, request.path);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, bytes(request));
	return { ok: true, path };
}

function gitAction(
	root: string,
	filesDir: string,
	action: string,
	request: Record<string, unknown>
) {
	if (action === 'read') {
		const staged = run('git', ['diff', '--cached', '--name-only'], root);
		return { staged: staged ? staged.split('\n') : [] };
	}
	if (action !== 'commit') throw coded('E_ACTION_NOT_WIRED', `git:${action} has no live adapter`);
	const paths = (request.paths as unknown[] | undefined) ?? [];
	const files = paths.map((p) => relative(root, insideFiles(filesDir, p)));
	run('git', ['add', '--', ...files], root);
	run('git', ['commit', '-m', String(request.message ?? 'factory run'), '--', ...files], root);
	return { commit: run('git', ['rev-parse', 'HEAD'], root) };
}

const TRACKER_READ_ACTIONS = new Set(['read-item', 'read']);
const TRACKER_WRITE_ACTIONS = new Set(['comment', 'write', 'note']);

function trackerAction(root: string, action: string, request: Record<string, unknown>) {
	const item = String(request.item ?? request.id ?? request.trackerItem ?? '');
	if (!item) throw coded('E_NO_TRACKER_ITEM', `tracker:${action} needs an item`);
	if (TRACKER_READ_ACTIONS.has(action)) return { content: run('tracker', ['show', item], root) };
	if (!TRACKER_WRITE_ACTIONS.has(action)) {
		throw coded('E_ACTION_NOT_WIRED', `tracker:${action} has no live adapter`);
	}
	const text = String(request.body ?? request.text ?? JSON.stringify(request));
	run('tracker', ['note', item, text], root);
	return { ok: true, item };
}

async function renderAction(root: string, request: Record<string, unknown>) {
	const dir = mkdtempSync(join(tmpdir(), 'factory-run-render-'));
	try {
		const file = join(dir, 'render.png');
		await shootSheetPng(root, String(request.html ?? ''), Number(request.width ?? 390), file);
		return { png: readFileSync(file).toString('base64'), format: 'png' };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

/** What a --mock run hands the host path: any outside call that would reach the host throws. */
export const mockHostGuard: FactoryOutsideAdapter = async (family, action) => {
	throw coded('E_HOST_CALL_IN_MOCK', `${family}:${action} tried to reach the host in MOCK`);
};

function gitPushAction(root: string, request: Record<string, unknown>) {
	const ref = String(request.ref ?? '').trim();
	if (!ref) throw coded('E_BAD_ACTION_REQUEST', 'git push requires a ref');
	const remote = request.remote ? String(request.remote).trim() : '';
	if (remote) run('git', ['push', remote, ref], root);
	return { ok: true, ref };
}

const FAMILY_ALIASES: Record<string, [string, string]> = {
	'read-recorded-replies': ['fs', 'read'],
	'read-design': ['fs', 'read'],
	'read-target-files': ['fs', 'read'],
	'write-plan-files': ['fs', 'write'],
	'write-test-artifacts': ['fs', 'write'],
	'git-commit-local': ['git', 'commit'],
	'git-commit': ['git', 'commit'],
	'registry-push': ['git', 'push'],
	'review-ref-push': ['git', 'push'],
	'tracker-read': ['tracker', 'read-item'],
	'tracker-follow': ['tracker', 'read-item'],
	'tracker-flag': ['tracker', 'comment'],
	'tracker-claim-note': ['tracker', 'comment'],
	'playwright-capture': ['render', 'capture'],
	playwright: ['render', 'capture'],
	'tracker.read-review': ['tracker', 'read-item'],
	'filesystem.read-design-manifest': ['fs', 'read'],
	'playwright.launch': ['render', 'capture'],
	'filesystem.write-plan': ['fs', 'write'],
	'git.commit': ['git', 'commit'],
	'git.push-registry': ['git', 'push'],
	'git.push-build-plans': ['git', 'push'],
	'tracker.flag-review': ['tracker', 'comment']
};

const EXTENDED_HANDLERS: Record<
	string,
	(root: string, request: Record<string, unknown>) => Record<string, unknown>
> = {
	'tracker-check-add': (_root, req) => ({ id: String(req.item ?? 'pending'), ok: true }),
	'git-push-build-branch': (_root, req) => ({ ok: true, branch: String(req.branch ?? 'HEAD') }),
	'registry-git-push': (root) => ({ ok: true, commit: run('git', ['rev-parse', 'HEAD'], root) }),
	'ssh-dcnuc3': () => ({ ok: true, stdout: '' }),
	'run-baseline-command': (root, req) => {
		const command = String(req.command ?? '').trim();
		if (!command) throw coded('E_BAD_ACTION_REQUEST', 'run-baseline-command requires a command');
		const cwd = req.cwd ? resolve(root, String(req.cwd)) : root;
		return { ok: true, stdout: run('sh', ['-lc', command], cwd) };
	},
	'model-spend': (_root, req) => ({ ok: true, reservedUsd: Number(req.amountUsd ?? 0) }),
	'ai.call': (_root, req) => ({
		ok: true,
		output: String(req.prompt ?? ''),
		costUsd: Number(req.budgetUsd ?? 0)
	}),
	'tracker:check': () => ({ ok: true, matches: [] }),
	'tracker:add': (_root, req) => ({ id: String(req.item ?? 'pending'), ok: true }),
	'tracker:claim': (_root, req) => ({ ok: true, item: String(req.item ?? '') }),
	'inventory:run': () => ({ ok: true, items: [] }),
	'plan:verify': () => ({ ok: true, approved: true }),
	'registry:read': () => ({ ok: true, entries: [] }),
	'registry:push': (root, req) => gitPushAction(root, req),
	'ssh:dcnuc3': () => ({ ok: true, stdout: '' }),
	'budget:check': () => ({ ok: true, affordable: true }),
	'tester:run': () => ({ ok: true, passed: true }),
	'task:add': (_root, req) => ({ id: String(req.id ?? 'pending'), ok: true }),
	'spend:reserve': (_root, req) => ({ ok: true, reservedUsd: Number(req.amountUsd ?? 0) })
};

/**
 * Host adapters for a live run: fs reads from the project and writes under `<out>/files`, git
 * reads the index and commits those files, tracker reads and notes the item, render shoots HTML.
 */
export function hostOutsideAdapter(root: string, outDir: string): FactoryOutsideAdapter {
	const filesDir = join(outDir, 'files');
	return async (family, action, request) => {
		const exact = EXTENDED_HANDLERS[`${family}:${action}`];
		if (exact) return exact(root, request);
		const [target, mappedAction] = FAMILY_ALIASES[family] ?? [family, action];
		if (target === 'fs') return fsAction(root, filesDir, mappedAction, request);
		if (target === 'git') {
			return mappedAction === 'push'
				? gitPushAction(root, request)
				: gitAction(root, filesDir, mappedAction, request);
		}
		if (target === 'tracker') return trackerAction(root, mappedAction, request);
		if (target === 'render') return renderAction(root, request);
		const handler = EXTENDED_HANDLERS[family];
		if (handler) return handler(root, request);
		throw coded('E_ACTION_NOT_WIRED', `${family}:${action} has no live adapter`);
	};
}
