// @harness-uid u_kw7hf3onif
import type { FactoryActionShape } from './factoryActionShapes.types';

const shape = (takes: string[], returns: string[]): FactoryActionShape => ({ takes, returns });

export const FS_READ = shape(['path'], ['content']);
export const FS_WRITE = shape(['path', 'content', 'encoding?'], ['ok', 'path']);
export const RENDER = shape(['html', 'width?'], ['png', 'format']);
const GIT_COMMIT = shape(['paths', 'message?'], ['commit']);
const GIT_PUSH = shape(['ref', 'remote?'], ['ok', 'ref']);
const TRACKER_READ = shape(['item'], ['content']);
const TRACKER_COMMENT = shape(['item', 'body'], ['ok', 'item']);

export interface LinkedTrackerActionContract {
	action: 'tracker:read' | 'tracker:write';
	shape: FactoryActionShape;
}

/** Operation-specific request/reply shapes for narrow linked Mac Tracker factories. */
export const LINKED_TRACKER_SHAPES: Record<string, LinkedTrackerActionContract> = {
	ReadOpenAsksLinked: {
		action: 'tracker:read',
		shape: shape(['operation'], ['status', 'asks', 'total', 'readAt'])
	},
	ReadAgentsLinked: {
		action: 'tracker:read',
		shape: shape(['operation'], ['status', 'agents', 'total', 'readAt', 'changedAt'])
	},
	ReadTaskDetailLinked: {
		action: 'tracker:read',
		shape: shape(['operation', 'itemId'], ['status', 'task', 'readAt', 'changedAt'])
	},
	ReadTasksBoardLinked: {
		action: 'tracker:read',
		shape: shape(['operation', 'column?', 'offset?', 'limit?'], ['status', 'columns', 'readAt', 'changedAt'])
	},
	ReadPlansLinked: {
		action: 'tracker:read',
		shape: shape(['operation'], ['status', 'plans', 'total', 'readAt', 'changedAt'])
	},
	ReadRemindersLinked: {
		action: 'tracker:read',
		shape: shape(['operation'], ['status', 'reminders', 'total', 'readAt', 'changedAt'])
	},
	ReadChiefMessagesLinked: {
		action: 'tracker:read',
		shape: shape(['operation'], ['status', 'messages', 'readAt', 'changedAt'])
	},
	SubmitAnswerLinked: {
		action: 'tracker:write',
		shape: shape(
			['operation', 'id', 'agentId', 'itemId', 'question', 'text', 'option?', 'confirmed?'],
			['id', 'status', 'messageId']
		)
	},
	SendChiefMessageLinked: {
		action: 'tracker:write',
		shape: shape(
			['operation', 'id', 'agentId', 'itemId', 'kind', 'question', 'text'],
			['id', 'status', 'messageId']
		)
	}
};

/** Resolve the linked Tracker operation name from a planned part (or plan name), or undefined for non-linked parts. */
export function linkedOperationForPart(
	part: { name?: string; stepId?: string; unitId?: string },
	planName?: string
): string | undefined {
	if (planName && Object.hasOwn(LINKED_TRACKER_SHAPES, planName)) return planName;
	if (part.name && Object.hasOwn(LINKED_TRACKER_SHAPES, part.name)) return part.name;
	const unit = (part.unitId ?? '').toLowerCase();
	if (unit) {
		for (const op of Object.keys(LINKED_TRACKER_SHAPES)) {
			if (unit.includes(op.toLowerCase())) return op;
		}
	}
	if (part.name === 'ReadOpenAsks' && part.stepId === 'read-open-asks') return 'ReadOpenAsksLinked';
	return undefined;
}

export const FIXED_ACTION_SHAPES: Record<string, FactoryActionShape> = {
	'd1:read': shape(
		['operation', 'taskId?', 'cursor?', 'limit?', 'status?', 'after?'],
		[
			'tasks',
			'nextCursor',
			'task',
			'latestNote',
			'agents',
			'asks',
			'plans',
			'runs',
			'liveReminders',
			'storedReminders',
			'quota',
			'quotaUsage',
			'syncedAt',
			'requests',
			'providerPreference',
			'status',
			'overview',
			'messages'
		]
	),
	'd1:write': shape(['operation', 'taskId', 'requestId', 'action?', 'message?'], ['receipt', 'syncResult']),
	'projects:read': shape(
		['operation', 'projectId?', 'kind?', 'partId?', 'commit?'],
		['projects', 'project', 'commit', 'overview', 'kind', 'items', 'detail']
	),
	'projects:write': shape(['operation', 'name?', 'repositoryId?', 'projectId?'], ['project', 'ok']),
	'remote:read': shape(
		['operation', 'linked?', 'hostId?'],
		['computers', 'hostId', 'hostKey', 'origin']
	),
	'remote:write': shape(['operation', 'hostId?'], ['ok']),
	'personal:read': shape(
		['operation'],
		['mock', 'scope', 'agents', 'drafts', 'replyTasks', 'reminders', 'calendarItems', 'chess']
	),
	'personal:write': shape(['operation', 'scope?'], ['scope', 'ok']),
	'auth:read': shape(
		['operation'],
		['actor', 'configured', 'clientId', 'emailProof', 'devices', 'currentDeviceId']
	),
	'auth:write': shape(
		['operation', 'credential?', 'csrf?', 'code?', 'deviceId?', 'handoffId?'],
		['actor', 'emailProof', 'challenge', 'ok']
	),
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
	'tracker:answer': shape(['item', 'body', 'option?', 'confirmed?'], ['ok', 'item']),
	'tracker:note': TRACKER_COMMENT,
	'tracker:check': shape(['topic?'], ['ok', 'matches']),
	'tracker:add': shape(['title', 'body?'], ['id', 'ok']),
	'tracker:claim': shape(['item', 'paths?'], ['ok', 'item']),
	'inventory:run': shape(['name?'], ['ok', 'items']),
	'plan:verify': shape(['planId?', 'name?'], ['ok', 'approved']),
	'registry:read': shape(['ref?', 'path?'], ['ok', 'entries']),
	'registry:push': GIT_PUSH,
	'registry:settle-parts': shape(['parts?', 'plan?'], ['ok', 'settled']),
	'registry:update': shape(['parts?', 'components?'], ['ok', 'updated']),
	'ssh:dcnuc3': shape(['command', 'cwd?'], ['ok', 'stdout']),
	'budget:check': shape(['amountUsd?', 'budgetUsd?'], ['ok', 'affordable']),
	'tester:run': shape(['target?', 'command?'], ['ok', 'passed']),
	'test:run-part-tester': shape(['part?', 'target?'], ['ok', 'passed']),
	'part-tester:run': shape(['part?', 'target?'], ['ok', 'passed']),
	'judge:prepare': shape(['targets?', 'plan?'], ['ok', 'prepared']),
	'target:prepare': shape(['targets?', 'plan?'], ['ok', 'prepared']),
	'receipt:read': shape(['item?', 'branch?'], ['ok', 'receipt']),
	'git:create-build-branch': shape(['branch?', 'item?'], ['ok', 'branch']),
	'git:commit-wave-parts': shape(['paths?', 'message?'], ['ok', 'commit']),
	'git:push-build-branch': shape(['branch?', 'remote?'], ['ok', 'branch']),
	'git:push-branch': shape(['branch?', 'remote?'], ['ok', 'branch']),
	'queue:requeue-blamed-children': shape(['children?', 'failures?'], ['ok', 'requeued']),
	'factory:run-module-unit-tests': shape(['part?', 'contract?'], ['ok', 'passed']),
	'module-tests:invoke': shape(['part?', 'contract?'], ['ok', 'passed']),
	'factory:run-test-factory': shape(['target?', 'modes?', 'budgetUsd?'], ['ok', 'passed']),
	'test-factory:invoke': shape(['target?', 'modes?', 'budgetUsd?'], ['ok', 'passed']),
	'task:add': shape(['title', 'body?'], ['id', 'ok']),
	'spend:reserve': shape(['amountUsd', 'stepId?'], ['ok', 'reservedUsd'])
};

export const FAMILY_ACTION_SHAPES: Record<string, FactoryActionShape> = {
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
