import { expect, test } from 'vitest';
import {
	CommentsFactoryError,
	projectCommentsView,
	projectCommentThread,
	projectWaitingWork,
	scopeCommentTarget
} from '../../src/lib/factories/CommentsFactory';
import type { CommentProjectScopeInput } from '../../src/lib/factories/CommentsFactory.types';

const scope: CommentProjectScopeInput = {
	projectId: 'proj-harbor',
	authorized: true,
	host: 'staging.harbor.example',
	allowedHosts: ['staging.harbor.example'],
	expectedRevision: '7'
};

function expectCode(run: () => unknown, code: string) {
	let caught: unknown;
	try {
		run();
	} catch (error) {
		caught = error;
	}
	expect(caught).toBeInstanceOf(CommentsFactoryError);
	expect((caught as CommentsFactoryError).code).toBe(code);
}

test('scopes picked part against design version and environment/app version', () => {
	const design = scopeCommentTarget({
		pickedPart: { id: 'part-header', name: 'Header', pageId: 'page-home', revision: 7 },
		target: { designVersion: 'v18', revision: 7 },
		scope,
		idempotencyKey: 'cmt-key-01'
	});
	expect(design).toMatchObject({
		partId: 'part-header',
		pageId: 'page-home',
		resolution: 'design-version',
		designVersion: 'v18',
		anchoredTo: 'part',
		authorized: true,
		idempotencyKey: 'cmt-key-01'
	});
	const app = scopeCommentTarget({
		pickedPart: { id: 'part-cta', pageId: 'page-home', revision: 7 },
		target: { environment: 'staging', appVersion: '4.2.1', revision: 7 },
		scope
	});
	expect(app).toMatchObject({
		resolution: 'environment-app-version',
		environment: 'staging',
		appVersion: '4.2.1',
		designVersion: null
	});
});

test('fails closed on unauthorized scope, host mismatch, missing version, or stale revision', () => {
	const part = { id: 'part-header', revision: 7 };
	const target = { designVersion: 'v18', revision: 7 };
	expectCode(
		() => scopeCommentTarget({ pickedPart: part, target, scope: { ...scope, authorized: false } }),
		'AGENT_CANNOT_MAKE_CHANGE'
	);
	expectCode(
		() =>
			scopeCommentTarget({ pickedPart: part, target, scope: { ...scope, host: 'evil.example' } }),
		'AGENT_CANNOT_MAKE_CHANGE'
	);
	expectCode(
		() => scopeCommentTarget({ pickedPart: part, target: { revision: 7 }, scope }),
		'AGENT_CANNOT_MAKE_CHANGE'
	);
	expectCode(
		() =>
			scopeCommentTarget({
				pickedPart: { id: 'part-header', revision: 6 },
				target: { designVersion: 'v18', revision: 6 },
				scope
			}),
		'AGENT_CANNOT_MAKE_CHANGE'
	);
});

test('handles microphone denial and gone picked parts strictly and with UI fallbacks', () => {
	const target = { designVersion: 'v18', revision: 7 };
	const gone = { id: 'part-gone', pageId: 'page-home', exists: false, revision: 7 };
	expectCode(
		() => scopeCommentTarget({ pickedPart: gone, target, scope, microphoneAllowed: false }),
		'MICROPHONE_NOT_ALLOWED'
	);
	expectCode(() => scopeCommentTarget({ pickedPart: gone, target, scope }), 'PICKED_PART_GONE');
	const view = projectCommentsView({
		pickedPart: gone,
		target,
		scope,
		microphoneAllowed: false,
		draft: { text: 'Still keep this comment on the page.' },
		comments: []
	});
	expect(view.openKeyboard).toBe(true);
	expect(view.scopedTarget).toMatchObject({
		anchoredTo: 'page',
		pageId: 'page-home',
		fallbackReason: 'PICKED_PART_GONE'
	});
	expect(view.unsentOnDevice).toMatchObject({ sent: false, localOnly: true, storedOnDevice: true });
	expectCode(
		() =>
			projectCommentsView({
				pickedPart: { ...gone, revision: 6 },
				target: { designVersion: 'v18', revision: 6 },
				scope,
				comments: []
			}),
		'AGENT_CANNOT_MAKE_CHANGE'
	);
});

test('projects scoped threads, sanitizes attachment URIs, and deduplicates unsent drafts', () => {
	const target = scopeCommentTarget({
		pickedPart: { id: 'part-header', pageId: 'page-home', revision: 7 },
		target: { designVersion: 'v18', revision: 7 },
		scope
	});
	const draft = {
		text: 'Header wraps tightly.',
		photos: [
			{ id: 'p1', name: 'ok.png', uri: 'local://drafts/ok.png' },
			{ id: 'p2', name: 'bad.png', uri: 'javascript:alert(1)' }
		]
	};
	const result = projectCommentThread({
		scopedTarget: target,
		draft,
		comments: [
			{ id: 'c-other', projectId: 'other-proj', text: 'Should be filtered out' },
			{ id: 'c-1', text: 'Earlier note', status: 'open', sent: true }
		]
	});
	expect(result.commentThreads.map((t) => t.id)).toEqual(['c-1', 'thread-part-header-2']);
	expect(result.unsentOnDevice?.photos[0].uri).toBe('local://drafts/ok.png');
	expect(result.unsentOnDevice?.photos[1].uri).toBeUndefined();
	expect(result.markers).toHaveLength(2);
	const retry = projectCommentThread({
		scopedTarget: target,
		draft,
		comments: result.commentThreads
	});
	expect(retry.commentThreads).toHaveLength(2);
});

test('projects waiting tasks and blocked threads while skipping resolved items', () => {
	const blocked = {
		id: 'th-blocked',
		title: 'Pricing choice',
		text: 'Pick a price',
		status: 'open' as const,
		agentCanMakeChange: false,
		reason: 'Needs owner choice.'
	};
	const items = projectWaitingWork({
		commentThreads: [
			blocked,
			{ ...blocked, id: 'th-covered', title: 'Hero image' },
			{ ...blocked, id: 'th-done', status: 'resolved' as const }
		],
		markers: [{ id: 'm1', threadId: 'th-blocked', picked: true, exists: true }],
		tasksMadeFromThem: [
			{
				id: 'task-1',
				sourceThreadId: 'th-covered',
				title: 'Choose hero',
				status: 'waiting-for-you',
				reason: 'Pick one.'
			},
			{ id: 'task-2', title: 'Completed item', status: 'done' }
		]
	});
	expect(items.map((i) => [i.kind, i.id])).toEqual([
		['task', 'task-1'],
		['thread', 'th-blocked']
	]);
	expectCode(
		() =>
			projectWaitingWork({
				commentThreads: [blocked],
				markers: [],
				tasksMadeFromThem: [],
				strict: true
			}),
		'AGENT_CANNOT_MAKE_CHANGE'
	);
});
