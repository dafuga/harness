// @harness-uid u_kw7hf3onif
import { taskCalls } from './factoryActionShapes';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FactoryOutsideAdapter } from './factoryRun.types';
import type { TasksDataPort } from './factoryRunAdapters.types';
import { checkDesignRequest, renderAction } from './factoryRunAdapterDesign';
import {
	DESIGN_ACTIONS,
	EXTENDED_HANDLERS,
	FAMILY_ALIASES,
	gitPushAction,
	isOutsideActionWired,
	unwiredOutsideActions
} from './factoryRunAdapterRegistry';
import { runArtifacts } from './factoryRunCommit';
import { runTrackerCommandWithRetry } from './factoryRunTrackerRetry';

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

async function trackerAction(root: string, action: string, request: Record<string, unknown>) {
	const item = trackerItem(request);
	if (!item) throw coded('E_NO_TRACKER_ITEM', `tracker:${action} needs an item`);
	if (action === 'read-approval')
		return { content: await runTrackerCommandWithRetry(['review', item], root) };
	if (action === 'request-review') {
		if (!request.body) throw coded('E_BAD_ACTION_REQUEST', 'Review needs a question');
		await runTrackerCommandWithRetry(['alert', item, String(request.body)], root);
		return { ok: true, item };
	}
	if (TRACKER_READ_ACTIONS.has(action))
		return { content: await runTrackerCommandWithRetry(['show', item], root) };
	if (!TRACKER_WRITE_ACTIONS.has(action)) {
		throw coded('E_ACTION_NOT_WIRED', `tracker:${action} has no live adapter`);
	}
	const text = String(request.body ?? request.text ?? JSON.stringify(request));
	await runTrackerCommandWithRetry(['note', item, text], root);
	return { ok: true, item };
}

/** What a --mock run hands the host path: any outside call that would reach the host throws. */
export const mockHostGuard: FactoryOutsideAdapter = async (family: string, action: string) => {
	throw coded('E_HOST_CALL_IN_MOCK', `${family}:${action} tried to reach the host in MOCK`);
};

/** The Hub supplies an authenticated, owner-bound port. CLI inputs never supply a DB or principal. */
function callTaskData(action: string, request: unknown, port?: TasksDataPort) {
	if (action !== 'read' && action !== 'write')
		throw coded('E_ACTION_NOT_WIRED', 'Unknown data action');
	if (!port) throw coded('E_ACTION_NOT_WIRED', 'Authenticated owner-bound data module required');
	const result = taskCalls[action].safeParse(request);
	if (!result.success) throw coded('E_BAD_ACTION_REQUEST', 'Invalid data module request');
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
