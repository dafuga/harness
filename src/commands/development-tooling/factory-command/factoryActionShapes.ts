// @harness-uid u_kw7hf3onif
import type { FactoryModelScript } from './factoryBuild.types';
import type { FactoryActionCall, FactoryActionShape } from './factoryActionShapes.types';

const shape = (takes: string[], returns: string[]): FactoryActionShape => ({ takes, returns });
const FS_READ = shape(['path'], ['content']);
const FS_WRITE = shape(['path', 'content', 'encoding?'], ['ok', 'path']);
const FIXED: Record<string, FactoryActionShape> = {
	'git:read': shape([], ['staged']),
	'git:commit': shape(['paths', 'message?'], ['commit']),
	'tracker:read-item': shape(['item'], ['content']),
	'tracker:comment': shape(['item', 'body'], ['ok', 'item'])
};

const FAMILY_SHAPES: Record<string, FactoryActionShape> = {
	'tracker-read': shape(['item'], ['content']),
	'tracker-check-add': shape(['title', 'body?'], ['id', 'ok']),
	'tracker-claim-note': shape(['item', 'body?', 'paths?'], ['ok', 'item']),
	'git-commit': shape(['paths', 'message?'], ['commit']),
	'git-push-build-branch': shape(['branch', 'remote?'], ['ok', 'branch']),
	'registry-git-push': shape(['paths?', 'message?'], ['ok', 'commit']),
	'ssh-dcnuc3': shape(['command', 'cwd?'], ['ok', 'stdout']),
	'model-spend': shape(['amountUsd', 'stepId?'], ['ok', 'reservedUsd'])
};

/**
 * @pure
 * The request and reply shape of the live adapter (factoryRunAdapters) behind `family:action`,
 * or undefined when no live adapter handles it.
 */
export function liveActionShape(name: string): FactoryActionShape | undefined {
	const [family, action = ''] = name.split(':');
	if (family === 'fs') return action.startsWith('read') ? FS_READ : FS_WRITE;
	if (family === 'render') return shape(['html', 'width?'], ['png', 'format']);
	return FIXED[name] ?? FAMILY_SHAPES[family];
}

const braces = (fields: string[]) => (fields.length ? `{ ${fields.join(', ')} }` : '{}');

/** @pure Why the live adapter would not take this request, or undefined when it would. */
export function actionRequestReason(call: FactoryActionCall): string | undefined {
	const live = liveActionShape(call.action);
	if (!live) return `Called ${call.action}, which has no live adapter; use a wired action.`;
	const missing = live.takes.find((f) => !f.endsWith('?') && call.request[f] === undefined);
	if (!missing) return undefined;
	return `Called ${call.action} without ${missing}; the live adapter takes ${braces(live.takes)}.`;
}

/** @pure Why a scripted reply has a key the live adapter never returns, or undefined. */
export function actionReplyReason(
	name: string,
	script: FactoryModelScript | undefined
): string | undefined {
	const live = liveActionShape(name);
	const reply = script?.reply;
	if (!live || !reply || typeof reply !== 'object' || Array.isArray(reply)) return undefined;
	const extra = Object.keys(reply).find((key) => !live.returns.includes(key));
	if (!extra) return undefined;
	return `Scripted ${name} reply has ${extra}, which the live adapter never returns; it returns ${braces(live.returns)}.`;
}

/**
 * @pure
 * The refusal for a recorded outside call whose request or scripted reply the live adapter
 * would not accept or produce, or undefined when every call matches.
 */
export function actionShapeReason(
	calls: FactoryActionCall[],
	scripts: Record<string, FactoryModelScript> = {}
): string | undefined {
	for (const call of calls) {
		const reason =
			actionRequestReason(call) ?? actionReplyReason(call.action, scripts[call.action]);
		if (reason) return reason;
	}
	return undefined;
}

/** @pure One prompt line per permitted action naming its live request and reply shape. */
export function actionShapeLines(actions: string[]): string[] {
	return actions.map((name) => {
		const live = liveActionShape(name);
		if (!live) return `${name} has no live adapter yet; a call to it fails the row.`;
		return `${name} takes ${braces(live.takes)} and returns ${braces(live.returns)}.`;
	});
}
