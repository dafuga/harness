// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { execFileSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { FactoryOutsideAdapter } from './factoryRun.types';
import { parseArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import {
	DESIGN_ACTIONS,
	EXTENDED_HANDLERS,
	FAMILY_ALIASES,
	gitPushAction,
	isOutsideActionWired,
	unwiredOutsideActions
} from './factoryRunAdapterRegistry';
import { runArtifacts } from './factoryRunCommit';
import { shootSheetPng } from './factoryPlanTable';

export { isOutsideActionWired, unwiredOutsideActions };

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function run(cmd: string, args: string[], cwd: string): string {
	return execFileSync(cmd, args, { cwd, encoding: 'utf8', timeout: 60_000 }).trim();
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
	artifacts: ReturnType<typeof runArtifacts>,
	action: string,
	request: Record<string, unknown>
) {
	if (action.startsWith('read')) {
		return { content: readFileSync(resolve(root, String(request.path)), 'utf8') };
	}
	return artifacts.write(request.path, bytes(request));
}

function gitAction(
	root: string,
	artifacts: ReturnType<typeof runArtifacts>,
	action: string,
	request: Record<string, unknown>
) {
	if (action === 'read') {
		const staged = run('git', ['diff', '--cached', '--name-only'], root);
		return { staged: staged ? staged.split('\n') : [] };
	}
	if (action !== 'commit') throw coded('E_ACTION_NOT_WIRED', `git:${action} has no live adapter`);
	return artifacts.commit(request);
}

const TRACKER_READ_ACTIONS = new Set(['read-item', 'read']);
const TRACKER_WRITE_ACTIONS = new Set(['comment', 'write', 'note']);

function trackerItem(request: Record<string, unknown>) {
	return String(request.item ?? request.id ?? request.trackerItem ?? '');
}

function trackerAction(root: string, action: string, request: Record<string, unknown>) {
	const item = trackerItem(request);
	if (!item) throw coded('E_NO_TRACKER_ITEM', `tracker:${action} needs an item`);
	if (action === 'read-approval') return { content: run('tracker', ['review', item], root) };
	if (action === 'request-review') {
		if (!request.body) throw coded('E_BAD_ACTION_REQUEST', 'Review needs a question');
		run('tracker', ['alert', item, String(request.body)], root);
		return { ok: true, item };
	}
	if (TRACKER_READ_ACTIONS.has(action)) return { content: run('tracker', ['show', item], root) };
	if (!TRACKER_WRITE_ACTIONS.has(action)) {
		throw coded('E_ACTION_NOT_WIRED', `tracker:${action} has no live adapter`);
	}
	const text = String(request.body ?? request.text ?? JSON.stringify(request));
	run('tracker', ['note', item, text], root);
	return { ok: true, item };
}

function boardViewport(request: Record<string, unknown>) {
	if (request.artboard !== true) return undefined;
	const { width, height } = request;
	const size =
		typeof width === 'number' &&
		typeof height === 'number' &&
		parseArtboardSize(width + 'x' + height);
	if (!size) throw coded('E_BAD_ACTION_REQUEST', 'Expected a supported artboard width and height');
	return size;
}

async function renderAction(root: string, request: Record<string, unknown>) {
	const board = boardViewport(request);
	const dir = mkdtempSync(join(tmpdir(), 'factory-run-render-'));
	try {
		const file = join(dir, 'render.png');
		const size = board ?? Number(request.width ?? 390);
		await shootSheetPng(root, String(request.html ?? ''), size, file);
		const png = readFileSync(file);
		if (
			board &&
			(png.length < 24 ||
				png.readUInt32BE(16) !== board.width ||
				png.readUInt32BE(20) !== board.height)
		)
			throw coded('E_BAD_ACTION_RESULT', 'Captured PNG differs from the declared artboard size');
		return { png: png.toString('base64'), format: 'png' };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

const DESIGN_FILE = /^designs\/[\w-]+\/[\w.-]+\.(?:html|png|json|md)$/;
const SHARED_INPUT =
	/^packages\/reports\/src\/(?:configs\/shared-primitives\/appStyleTokensConfig\.ts|components\/(?:explorer-ui\/explorer-kit\/)?(?:Card|Pill|Notice|EmptyState|Modal|Select)\.svelte)$/;

function allowedDesignFile(action: string, path: string) {
	const read = action === 'repo:read-design-inputs';
	const approval = action === 'repo:write-approved-json' || action === 'git:commit-approved';
	if (read) return SHARED_INPUT.test(path) || DESIGN_FILE.test(path);
	return DESIGN_FILE.test(path) && approval === path.toLowerCase().endsWith('/approved.json');
}

function checkDesignPath(base: string, action: string, path: unknown) {
	if (typeof path !== 'string' || !allowedDesignFile(action, path))
		throw coded('E_PATH_OUTSIDE', 'Expected a scoped design file');
	if (lstatSync(base, { throwIfNoEntry: false })?.isSymbolicLink())
		throw coded('E_PATH_OUTSIDE', 'Design paths cannot use symbolic links');
	let current = base;
	for (const segment of path.split('/')) {
		current = join(current, segment);
		if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink())
			throw coded('E_PATH_OUTSIDE', 'Design paths cannot use symbolic links');
	}
}

function checkDesignRequest(
	root: string,
	filesDir: string,
	action: string,
	request: Record<string, unknown>
) {
	if (!Object.hasOwn(DESIGN_ACTIONS, action)) return;
	const base = action === 'repo:read-design-inputs' ? root : filesDir;
	if (action.startsWith('tracker:')) return;
	const paths = action.startsWith('git:') ? request.paths : [request.path];
	if (!Array.isArray(paths) || !paths.length)
		throw coded('E_BAD_ACTION_REQUEST', 'Missing design paths');
	for (const path of paths) checkDesignPath(base, action, path);
	if (new Set(paths.map((path) => path.split('/')[1])).size !== 1)
		throw coded('E_PATH_OUTSIDE', 'Commit files for one design at a time');
}

/** What a --mock run hands the host path: any outside call that would reach the host throws. */
export const mockHostGuard: FactoryOutsideAdapter = async (family: string, action: string) => {
	throw coded('E_HOST_CALL_IN_MOCK', `${family}:${action} tried to reach the host in MOCK`);
};

const token = z.string().trim().min(1).max(256);
const taskKey = { taskId: token };
const writeKey = { ...taskKey, requestId: token };
const taskCalls = {
	read: z.discriminatedUnion('operation', [
		z.strictObject({
			operation: z.literal('ReadTasks'),
			cursor: token.optional(),
			limit: z.number().int().min(1).max(100).optional(),
			status: token.optional()
		}),
		z.strictObject({ operation: z.literal('ReadTaskDetail'), ...taskKey })
	]),
	write: z.discriminatedUnion('operation', [
		z.strictObject({ operation: z.literal('ControlTask'), ...writeKey, action: token }),
		z.strictObject({
			operation: z.literal('OpenTaskChat'),
			...writeKey,
			message: z.string().trim().min(1).max(8000)
		})
	])
};
type TasksDataPort = (
	operation: 'ReadTasks' | 'ReadTaskDetail' | 'ControlTask' | 'OpenTaskChat',
	args: Record<string, unknown>
) => Promise<Record<string, unknown>>;

/** The Hub supplies an authenticated, owner-bound port. CLI inputs never supply a DB or principal. */
function callTaskData(action: string, request: unknown, port?: TasksDataPort) {
	if (action !== 'read' && action !== 'write')
		throw coded('E_ACTION_NOT_WIRED', 'Unknown data action');
	if (!port) throw coded('E_ACTION_NOT_WIRED', 'Authenticated TasksData binding required');
	const result = taskCalls[action].safeParse(request);
	if (!result.success) throw coded('E_BAD_ACTION_REQUEST', 'Invalid TasksData request');
	const { operation, ...args } = result.data;
	return port(operation, args);
}

/**
 * Host adapters for a live run: fs reads from the project and writes under `<out>/files`, git
 * reads the index and commits those files, tracker reads and notes the item, render shoots HTML.
 */
export function hostOutsideAdapter(
	root: string,
	outDir: string,
	tasksData?: TasksDataPort
): FactoryOutsideAdapter {
	const outside = projectHostAdapter(root, outDir);
	return async (family, action, request) =>
		family === 'd1' ? callTaskData(action, request, tasksData) : outside(family, action, request);
}
function projectHostAdapter(root: string, outDir: string): FactoryOutsideAdapter {
	const filesDir = resolve(outDir, 'files');
	const artifacts = runArtifacts(root, filesDir);
	return async (family, action, request) => {
		const exact = EXTENDED_HANDLERS[`${family}:${action}`];
		if (exact) return exact(root, request, outDir);
		const key = `${family}:${action}`;
		checkDesignRequest(root, filesDir, key, request);
		const [target, mappedAction] = DESIGN_ACTIONS[key] ??
			FAMILY_ALIASES[family] ?? [family, action];
		if (target === 'fs') return fsAction(root, artifacts, mappedAction, request);
		if (target === 'git') {
			return mappedAction === 'push'
				? gitPushAction(root, request)
				: gitAction(root, artifacts, mappedAction, request);
		}
		if (target === 'tracker') return trackerAction(root, mappedAction, request);
		if (target === 'render') return renderAction(root, request);
		const handler = EXTENDED_HANDLERS[family];
		if (handler) return handler(root, request, outDir);
		throw coded('E_ACTION_NOT_WIRED', `${family}:${action} has no live adapter`);
	};
}
