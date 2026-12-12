// @harness-uid u_kw7hf3onif
import { parseArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import type { FactoryModelScript } from './factoryBuild.types';
import type { FactoryActionCall, FactoryActionShape } from './factoryActionShapes.types';

const shape = (takes: string[], returns: string[]): FactoryActionShape => ({ takes, returns });
const FS_READ = shape(['path'], ['content']);
const FS_WRITE = shape(['path', 'content', 'encoding?'], ['ok', 'path']);
const RENDER = shape(['html', 'width?', 'height?', 'artboard?'], ['png', 'format']);
const GIT_COMMIT = shape(['paths', 'message?'], ['commit']);
const GIT_PUSH = shape(['ref', 'remote?'], ['ok', 'ref']);
const TRACKER_READ = shape(['item'], ['content']);
const TRACKER_COMMENT = shape(['item', 'body'], ['ok', 'item']);
const FIXED: Record<string, FactoryActionShape> = {
	'repo:read-design-inputs': FS_READ,
	'repo:write-designs': FS_WRITE,
	'repo:write-approved-json': FS_WRITE,
	'git:commit-canvas': GIT_COMMIT,
	'git:commit-approved': GIT_COMMIT,
	'tracker:request-review': TRACKER_COMMENT,
	'tracker:read-approval': TRACKER_READ,
	'git:read': shape([], ['staged']),
	'git:commit': GIT_COMMIT,
	'git:push': GIT_PUSH,
	'tracker:read-item': TRACKER_READ,
	'tracker:read': TRACKER_READ,
	'tracker:comment': TRACKER_COMMENT,
	'tracker:write': TRACKER_COMMENT,
	'tracker:note': TRACKER_COMMENT,
	'tracker:check': shape(['topic?'], ['ok', 'matches']),
	'tracker:add': shape(['title', 'body?'], ['id', 'ok']),
	'tracker:claim': shape(['item', 'paths?'], ['ok', 'item']),
	'inventory:run': shape(['name?'], ['ok', 'items']),
	'plan:verify': shape(['planId?', 'name?'], ['ok', 'approved']),
	'registry:read': shape(['ref?', 'path?'], ['ok', 'entries']),
	'registry:push': GIT_PUSH,
	'registry:settle-parts': shape(['parts?', 'plan?'], ['ok', 'settled']),
	// Replay has no Git tip. The live wave adapter requires and verifies baseCommit.
	'registry:update': shape(
		['parts', 'branch', 'baseCommit?'],
		['ok', 'updated', 'commit', 'branch', 'paths']
	),
	'ssh:dcnuc3': shape(['command', 'cwd?'], ['ok', 'stdout']),
	'budget:check': shape(['amountUsd?', 'budgetUsd?'], ['ok', 'affordable']),
	'tester:run': shape(['target?', 'command?'], ['ok', 'passed']),
	'test:run-part-tester': shape(['part?', 'target?'], ['ok', 'passed']),
	'part-tester:run': shape(
		['part', 'target'],
		['ok', 'passed', 'part', 'target', 'codeSha256', 'planSha256', 'rowSha256', 'screenshots']
	),
	'judge:prepare': shape(['targets?', 'plan?'], ['ok', 'prepared']),
	'target:prepare': shape(['targets', 'plan'], ['ok', 'prepared', 'judgeRows']),
	'receipt:read': shape(['item', 'branch?'], ['ok', 'receipt', 'commit']),
	'receipt:write': shape(['item', 'branch', 'receipt'], ['ok', 'branch', 'commit', 'receipt']),
	'git:create-build-branch': shape(['branch?', 'item?'], ['ok', 'branch']),
	'git:commit-wave-parts': shape(['paths?', 'message?'], ['ok', 'commit']),
	'git:push-build-branch': shape(['branch?', 'remote?'], ['ok', 'branch']),
	'git:push-branch': shape(
		[
			'branch',
			'remote?',
			'receipt?',
			'expectedCommit?',
			'wave?',
			'parts?',
			'baseCommit?',
			'commit?'
		],
		['ok', 'branch', 'commit', 'receipt', 'paths', 'updated']
	),
	'queue:requeue-blamed-children': shape(['children?', 'failures?'], ['ok', 'requeued']),
	'factory:run-module-unit-tests': shape(['part?', 'contract?'], ['ok', 'passed']),
	'module-tests:invoke': shape(
		['part'],
		[
			'ok',
			'passed',
			'status',
			'factory',
			'modes',
			'edgeCasesChecked',
			'costUsd',
			'paidCalls',
			'codeSha256',
			'planSha256',
			'paths',
			'parts'
		]
	),
	'factory:run-test-factory': shape(['target?', 'modes?', 'budgetUsd?'], ['ok', 'passed']),
	'test-factory:invoke': shape(
		['target', 'modes', 'budgetUsd'],
		['ok', 'passed', 'codeSha256', 'receipts']
	),
	'task:add': shape(['title', 'body?'], ['id', 'ok']),
	'spend:reserve': shape(['amountUsd', 'stepId?'], ['ok', 'reservedUsd'])
};
const FAMILY_SHAPES: Record<string, FactoryActionShape> = {
	'read-recorded-replies': FS_READ,
	'read-design': FS_READ,
	'read-target-files': FS_READ,
	'write-plan-files': FS_WRITE,
	'write-test-artifacts': FS_WRITE,
	'playwright-capture': RENDER,
	playwright: RENDER,
	'git-commit-local': GIT_COMMIT,
	'git-commit': GIT_COMMIT,
	'tracker-read': TRACKER_READ,
	'tracker-follow': TRACKER_READ,
	'tracker-flag': TRACKER_COMMENT,
	'tracker-check-add': shape(['title', 'body?'], ['id', 'ok']),
	'tracker-claim-note': shape(['item', 'body?', 'paths?'], ['ok', 'item']),
	'registry-push': GIT_PUSH,
	'review-ref-push': GIT_PUSH,
	'git-push-build-branch': shape(['branch', 'remote?'], ['ok', 'branch']),
	'registry-git-push': shape(['paths?', 'message?'], ['ok', 'commit']),
	'ssh-dcnuc3': shape(['command', 'cwd?'], ['ok', 'stdout']),
	'run-baseline-command': shape(['command', 'cwd?'], ['ok', 'stdout']),
	'model-spend': shape(['amountUsd', 'stepId?'], ['ok', 'reservedUsd']),
	'tracker.read-review': TRACKER_READ,
	'filesystem.read-design-manifest': FS_READ,
	'playwright.launch': RENDER,
	'ai.call': shape(['prompt', 'model?', 'budgetUsd?'], ['ok', 'output', 'costUsd']),
	'filesystem.write-plan': FS_WRITE,
	'git.commit': GIT_COMMIT,
	'git.push-registry': GIT_PUSH,
	'git.push-build-plans': GIT_PUSH,
	'tracker.flag-review': TRACKER_COMMENT
};

/**
 * @pure
 * The request and reply shape of the live adapter (factoryRunAdapters) behind `family:action`,
 * or undefined when no live adapter handles it.
 */
export function liveActionShape(name: string): FactoryActionShape | undefined {
	const [family, action = ''] = name.split(':');
	if (family === 'fs') return action.startsWith('read') ? FS_READ : FS_WRITE;
	if (family === 'render') return RENDER;
	return FIXED[name] ?? FAMILY_SHAPES[family];
}

const braces = (fields: string[]) => (fields.length ? `{ ${fields.join(', ')} }` : '{}');

/** @pure Why the live adapter would not take this request, or undefined when it would. */
export function actionRequestReason(call: FactoryActionCall): string | undefined {
	const live = liveActionShape(call.action);
	if (!live) return `Called ${call.action}, which has no live adapter; use a wired action.`;
	const missing = live.takes.find((f) => !f.endsWith('?') && call.request[f] === undefined);
	if (!missing && live === RENDER && call.request.artboard === true) {
		const { width, height } = call.request;
		if (
			typeof width !== 'number' ||
			typeof height !== 'number' ||
			!parseArtboardSize(width + 'x' + height)
		)
			return 'An artboard capture requires a supported numeric width and height.';
	}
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
