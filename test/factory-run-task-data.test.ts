import { expect, it } from 'vitest';
import {
	hostOutsideAdapter,
	unwiredOutsideActions
} from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
it('routes only typed task operations through an injected owner-bound data module', async () => {
	expect(unwiredOutsideActions(['d1:read', 'd1:write', 'd1:sql'])).toEqual(['d1:sql']);
	const raw = hostOutsideAdapter('.', '.');
	await expect(raw('d1', 'read', { operation: 'ReadTasks' })).rejects.toMatchObject({
		code: 'E_ACTION_NOT_WIRED'
	});
	const seen: string[] = [];
	const call = hostOutsideAdapter('.', '.', async (name, args) => {
		seen.push(name);
		return args;
	});
	expect(await call('d1', 'read', { operation: 'ReadTaskDetail', taskId: 'a' })).toEqual({
		taskId: 'a'
	});
	expect(
		await call('d1', 'write', {
			operation: 'ControlTask',
			taskId: 'a',
			action: 'stop',
			requestId: 'r'
		})
	).toMatchObject({ taskId: 'a' });
	for (const req of [
		{ operation: 'ReadTasks', sql: 'anything' },
		{ operation: 'ReadTasks', owner: 'a' },
		{ operation: 'OpenTaskChat' },
		{ operation: 'Unknown' }
	]) {
		await expect(call('d1', 'read', req)).rejects.toMatchObject({ code: 'E_BAD_ACTION_REQUEST' });
	}
	expect(seen).toEqual(['ReadTaskDetail', 'ControlTask']);
});

import { taskCallReason } from '../src/commands/development-tooling/factory-command/factoryBuildDeps';
import { liveActionShape } from '../src/commands/development-tooling/factory-command/factoryActionShapes';
it('rejects simulated queued receipts, changed requests and omitted reads in build rows', () => {
	const reply = { receipt: { status: 'queued', id: 'returned-by-db' } };
	const inputs = { taskId: 'a', action: 'stop', requestId: 'r' };
	const call = { action: 'd1:write', request: { operation: 'ControlTask', ...inputs } };
	const facts = {
		step: 'control-task',
		inputs,
		scripts: { 'd1:write': { reply } },
		value: reply,
		calls: [call]
	};
	expect(liveActionShape('d1:read')).toBeDefined();
	expect(taskCallReason(facts)).toBeUndefined();
	expect(taskCallReason({ ...facts, calls: [] })).toMatch(/exactly once/);
	expect(
		taskCallReason({
			...facts,
			value: { receipt: { status: 'queued', queuedAt: new Date(0).toISOString() } }
		})
	).toMatch(/result/);
	expect(taskCallReason({ ...facts, inputs: { ...inputs, taskId: 'b' } })).toMatch(/request/);
	expect(taskCallReason({ ...facts, step: 'read-tasks', calls: [] })).toMatch(/exactly once/);
});

import { resolveDomainBinding } from '../src/commands/development-tooling/factory-command/domainRegistryPlan';
it('routes task detail through operation modules, never the old page factory', () => {
	const base = {
		selector: '.note',
		label: 'Sample note',
		component: 'src/pages/TaskDetail.svelte',
		prop: 'sampleNote',
		factory: 'TaskDetailFactory',
		step: 'read-card',
		port: 'latestNote',
		kind: 'field' as const
	};
	for (const target of ['TaskDetail', 'HubTaskDetailPage']) {
		const { row, owner } = resolveDomainBinding(process.cwd(), target, base, null);
		expect(row).toMatchObject({
			factory: 'ReadTaskDetail',
			step: 'read-task-detail',
			port: 'latestNote',
			prop: 'latestNote',
			apiRequest: 'GET /api/tasks/:id'
		});
		expect(owner.moduleSha256).toBeTruthy();
		expect(
			resolveDomainBinding(
				process.cwd(),
				target,
				{ ...base, kind: 'action', step: 'open-chat', port: 'onOpenChat' },
				null
			).row
		).toMatchObject({
			factory: 'OpenTaskChat',
			port: 'message',
			apiRequest: 'POST /api/tasks/:id/chat'
		});
	}
});

import { extractHtmlDataFields } from '../src/commands/development-tooling/factory-command/uiWiringDataFields';

it('labels the task title, status, current work and note by role without fixture copy', () => {
	const html =
		'<main><h1 id="ny-title">Check tablet layout</h1><span class="ny-status">Running</span><div class="ny-current-work"><p>All nine labels</p></div><div class="ny-latest-note"><p>All nine labels</p></div></main>';
	const fields = extractHtmlDataFields(html);
	expect(fields.map((f) => f.field)).toEqual(
		expect.arrayContaining(['Task title', 'Task status', 'Current work', 'Latest note'])
	);
	expect(JSON.stringify(fields)).not.toMatch(/Check tablet layout|All nine labels/);
});

import { resolveDesignArtboards } from '../src/commands/development-tooling/factory-command/uiWiringArtboards';

it('plans read-only note text and never takes the next paragraph for current work', () => {
	const html =
		'<main><div class="ny-project-identity"><span class="ny-eyebrow">Fixture</span></div><div class="ny-task-facts"><div><strong>Astra</strong></div><span class="ny-task-start"><strong>09:20</strong></span></div><div class="ny-current-work"><h2>Work</h2></div><div class="ny-latest-note"><span class="ny-note-mark"><svg></svg></span><p>Note</p></div></main>';
	const input = {
		artboards: [
			{ name: 'TaskDetail: desktop', viewport: 'desktop', width: 1440, height: 900, html }
		]
	};
	const [board] = resolveDesignArtboards('.', input, 'HubTaskDetailPage');
	expect(board.html).toContain('<div class="ny-latest-note"><p>Note</p>');
	expect(resolveDesignArtboards('.', input, 'Other')[0].html).toBe(html);
	const fields = extractHtmlDataFields(board.html);
	expect(fields.find((f) => f.field === 'Current work')?.selector).toBe('main .ny-current-work h2');
	for (const prop of ['project', 'agent', 'startedAt']) {
		const field = fields.find(
			(f) =>
				f.label ===
				({ project: 'Project', agent: 'Agent', startedAt: 'Started' } as Record<string, string>)[
					prop
				]
		);
		expect(field).toBeDefined();
		const row = {
			...field!,
			kind: 'field' as const,
			component: 'src/pages/HubTaskDetailPage.svelte',
			factory: 'TaskDetailFactory',
			step: 'read-card',
			prop: 'sample',
			port: 'task'
		};
		expect(resolveDomainBinding(process.cwd(), 'HubTaskDetailPage', row, null).row).toMatchObject({
			prop,
			factory: 'ReadTaskDetail',
			port: 'task'
		});
	}
	const headingRow = {
		kind: 'field' as const,
		selector: 'h1#ny-title',
		label: 'SectionHeading',
		component: 'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte',
		factory: 'ui-local',
		step: 'title',
		prop: 'title',
		port: 'title',
		apiRequest: 'local only'
	};
	expect(resolveDomainBinding(process.cwd(), 'HubTaskDetailPage', headingRow, null).row).toMatchObject({
		component: headingRow.component,
		prop: 'title',
		factory: 'ui-local',
		port: 'title',
		apiRequest: 'local only'
	});
	const cardRow = {
		kind: 'field' as const,
		selector: 'main .ny-card',
		label: 'CardFrame',
		component: 'packages/reports/src/built/components/shared-primitives/CardFrame.svelte',
		factory: 'ui-local',
		step: 'heading',
		prop: 'heading',
		port: 'heading',
		apiRequest: 'local only'
	};
	expect(resolveDomainBinding(process.cwd(), 'HubTaskDetailPage', cardRow, null).row).toMatchObject({
		component: cardRow.component,
		prop: 'heading',
		factory: 'ui-local',
		port: 'heading',
		apiRequest: 'local only'
	});
});

import { answerContractIssue } from '../src/commands/development-tooling/factory-command/factoryBuildDeps';
it('checks every offered answer, Other and confirm against the signed-in wire contract', async () => {
	const valid = async ({ ask, choice, answerId }: Record<string, unknown>) => {
		const { agentId, itemId, question, options, confirm } = ask as {
			agentId: string;
			itemId: string;
			question: string;
			options: { label: string }[];
			confirm?: string;
		};
		const { option, confirmed, text } = choice as {
			option: number;
			confirmed?: boolean;
			text?: string;
		};
		if (confirm && !confirmed) throw Error('confirmation');
		if (option && !options[option - 1]) throw Error('range');
		return {
			answerRequest: {
				method: 'POST',
				path: '/api/hub-home/chat',
				body: {
					kind: 'answer',
					id: answerId,
					agentId,
					itemId,
					question,
					...(option
						? { option, text: options[option - 1].label, ...(confirmed ? { confirmed: true } : {}) }
						: { text: text?.trim() })
				}
			}
		};
	};
	expect(await answerContractIssue(valid)).toBeUndefined();
	expect(
		await answerContractIssue(async () => ({ answerRequest: { body: { kind: 'answer' } } }))
	).toMatch(/answer/);
	expect(
		await answerContractIssue(async (input) => valid({ ...input, choice: { option: 2 } }))
	).toMatch(/answer/);
});

it('restricts source to scheduled reads and verifies it survives the D1 call', () => {
	const reply = {runs: [], nextCursor: null};
	const check = (source:string, sent:string) => taskCallReason({
		step:'read-scheduled', inputs:{source},scripts:{'d1:read':{reply}},value:reply,
		calls:[{action:'d1:read',request:{operation:'ReadScheduled',source:sent}}]
	});
	for(const source of ['tracker','claude','all']) expect(check(source,source)).toBeUndefined();
	expect(check('tracker','all')).toMatch(/request/);
	expect(check('unknown','unknown')).toMatch(/request/);
});

it('rejects a scheduled list that requires a cursor or drops the selected source', async () => {
	const { contractIssue } = await import('../src/commands/development-tooling/factory-command/factoryBuildDeps');
	const part = { name:'ReadScheduled', stepId:'read-scheduled', contract:{outputs:['runs','nextCursor']} } as Parameters<typeof contractIssue>[0];
	const read = async (input:Record<string,unknown>,deps?:unknown) => {
		const db = deps as {d1:(mode:string,query:Record<string,unknown>)=>Promise<unknown>};
		return db.d1('read',{operation:'ReadScheduled',...input});
	};
	expect(await contractIssue(part,read)).toBeUndefined();
	expect(await contractIssue(part,(_input,deps)=>read({},deps))).toMatch(/First page/);
	expect(await contractIssue(part,async()=>{throw Error('cursor required');})).toMatch(/First page/);
});

it('readLines gives a concrete return-reply example and taskCallReason names exact key mismatches for ReadQuota and ReadOverviewStatus', async () => {
	const { readLines } = await import(
		'../src/commands/development-tooling/factory-command/domainFactoryInputs'
	);
	const quotaPrompt = (readLines({ name: 'ReadQuota', contract: { outputs: ['quota', 'quotaUsage', 'syncedAt'] } }) ?? []).join('\n');
	expect(quotaPrompt).toContain('return reply;');
	expect(quotaPrompt).toContain('["quota","quotaUsage","syncedAt"]');

	const quotaMismatch = taskCallReason({
		step: 'read-quota',
		inputs: {},
		calls: [{ action: 'd1:read', request: { operation: 'ReadQuota' } }],
		scripts: { 'd1:read': { reply: { quota: {}, quotaUsage: {} } } },
		value: { quota: {}, quotaUsage: {}, syncedAt: '2026-12-14T00:00:00Z' }
	});
	expect(quotaMismatch).toContain('quota, quotaUsage, syncedAt');
	expect(quotaMismatch).toContain('quota, quotaUsage');

	const overviewMismatch = taskCallReason({
		step: 'read-overview-status',
		inputs: {},
		calls: [{ action: 'd1:read', request: { operation: 'ReadOverviewStatus' } }],
		scripts: { 'd1:read': { reply: { status: { counts: {} } } } },
		value: { overview: { counts: {} } }
	});
	expect(overviewMismatch).toContain('overview');
	expect(overviewMismatch).toContain('status');

	// d1:read action shape must allow syncedAt (ReadQuota) and overview (ReadOverviewStatus) so return reply passes both action-shape and reply-identity checks
	const { actionShapeReason } = await import(
		'../src/commands/development-tooling/factory-command/factoryActionShapes'
	);
	expect(
		actionShapeReason(
			[{ action: 'd1:read', request: { operation: 'ReadQuota' } }],
			{ 'd1:read': { reply: { quota: {}, quotaUsage: {}, syncedAt: '2026-12-14T00:00:00Z' } } }
		)
	).toBeUndefined();
	expect(
		actionShapeReason(
			[{ action: 'd1:read', request: { operation: 'ReadOverviewStatus' } }],
			{ 'd1:read': { reply: { overview: { counts: {}, syncedAt: '2026-12-14T00:00:00Z' } } } }
		)
	).toBeUndefined();
	expect(
		actionShapeReason(
			[{ action: 'd1:read', request: { operation: 'ReadChiefMessages', after: 'msg-1' } }],
			{ 'd1:read': { reply: { messages: [{ id: 'msg-2', author: 'chief', text: 'Ready', time: '2026-12-14T00:00:00Z', deliveryState: 'delivered' }], syncedAt: '2026-12-14T00:00:00Z' } } }
		)
	).toBeUndefined();
});
