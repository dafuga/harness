import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	dockActivity,
	dockPillText,
	dockSummary,
	dockWait,
	hubDockModel
} from '../../packages/reports/src/components/projects-sessions/hub-home/hubDockModel';
import type {
	HomeAgent,
	HomeOpenAsk
} from '../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';
import type {
	HubDockModel,
	HubDockSource
} from '../../packages/reports/src/components/projects-sessions/hub-home/hubDockModel.types';

const since = '2026-11-29T08:00:00.000Z';
const now = Date.parse('2026-11-29T10:00:00.000Z');
const unitId = 'reports.function.projects-sessions-hub-home-hub-dock-model';

function record(state: string, symbol: string, input: unknown, output: unknown): void {
	recordExampleCases({ unitId, symbol, evidence: 'examples-cases', state, file: `${state}.json` }, [
		{ name: symbol, input, output }
	]);
}

function agent(id: string, itemId: string, task = ''): HomeAgent {
	return {
		id,
		name: id === 'web' ? 'Web' : id,
		state: 'working',
		sessions: 1,
		tasks: task ? [{ itemId, title: task, machine: null }] : [],
		subAgents: { sessions: 0, tasks: [] },
		itemId,
		task,
		machine: null,
		model: null,
		since,
		question: null,
		messages: []
	};
}

const web = agent('web', 'i1', 'Fix login');
const api = agent('api', 'i2');
const asks: HomeOpenAsk[] = [
	{
		itemId: 'q2',
		agentId: 'api',
		agentName: 'api',
		title: 'Deploy',
		question: 'Deploy now?',
		options: [],
		since: '2026-11-29T09:00:00.000Z'
	},
	{
		itemId: 'q1',
		agentId: 'api',
		agentName: 'api',
		title: 'Older',
		question: 'Older question?',
		options: [],
		since
	}
];
const source: HubDockSource = { agents: [web, api], asks: [], openAsks: asks };

test('Lists an asking agent once under its oldest question', () => {
	const model = hubDockModel(source, now);
	expect(model.asking).toEqual([{ agent: api, line: 'Older question?', since }]);
	expect(model.working).toEqual([{ agent: web, line: 'Fix login' }]);
	record(
		'lists-an-asking-agent-once-under-its-oldest-question',
		'hubDockModel',
		{ source, now },
		model
	);
});

test('Puts a Chief of Staff placeholder first in reachable', () => {
	const model = hubDockModel(source, now);
	expect(model.reachable[0]).toMatchObject({
		id: 'cos',
		name: 'Chief of Staff',
		state: 'idle',
		task: 'No current Tracker item',
		since: new Date(now).toISOString()
	});
	expect(model.reachable.slice(1)).toEqual([web, api]);
	record(
		'puts-a-chief-of-staff-placeholder-first-in-reachable',
		'hubDockModel',
		{ source, now },
		model
	);
});

test('Formats activity, wait, pill and summary lines', () => {
	const webActivity = dockActivity({ ...web, sessions: 2, subAgents: { sessions: 1, tasks: [] } });
	const cosActivity = dockActivity({
		...agent('cos', 'cos'),
		subAgents: { sessions: 2, tasks: [] }
	});
	const waits = [
		'2026-11-29T10:12:30.000Z',
		'2026-11-29T12:14:00.000Z',
		'2026-12-02T14:00:00.000Z',
		'2026-11-29T09:00:00.000Z'
	].map((time) => dockWait('2026-11-29T10:00:00.000Z', Date.parse(time)));
	expect(webActivity).toBe('Fix login (+2 more)');
	expect(cosActivity).toBe('Watching 2 sessions');
	expect(waits).toEqual(['12m', '2h 14m', '3d 4h', '0m']);
	const input = {
		web: { ...web, sessions: 2, subAgents: { sessions: 1, tasks: [] } },
		cos: { ...agent('cos', 'cos'), subAgents: { sessions: 2, tasks: [] } },
		since: '2026-11-29T10:00:00.000Z',
		times: [
			'2026-11-29T10:12:30.000Z',
			'2026-11-29T12:14:00.000Z',
			'2026-12-02T14:00:00.000Z',
			'2026-11-29T09:00:00.000Z'
		]
	};
	record('formats-activity-wait-pill-and-summary-lines', 'dockActivity', input, {
		webActivity,
		cosActivity
	});
	record('formats-activity-wait-pill-and-summary-lines', 'dockWait', input, waits);
});

test('Shows no pill when nobody is asking or working', () => {
	const empty: HubDockModel = { asking: [], questionCount: 0, working: [], reachable: [] };
	const one: HubDockModel = {
		...empty,
		asking: [{ agent: api, line: 'Question?', since }],
		questionCount: 1
	};
	const two: HubDockModel = {
		...empty,
		asking: [one.asking[0], { agent: web, line: 'Another?', since }],
		questionCount: 2
	};
	const working: HubDockModel = {
		...empty,
		working: [
			{ agent: web, line: 'Fix login' },
			{ agent: api, line: 'Build' }
		]
	};
	const results = [
		dockPillText(empty),
		dockSummary(empty),
		dockPillText(one),
		dockSummary(one),
		dockPillText(two),
		dockPillText(working)
	];
	expect(results).toEqual([
		null,
		'No questions · 0 working',
		'1 question',
		'1 question · 0 working',
		'2 questions',
		'2 working'
	]);
	record(
		'shows-no-pill-when-nobody-is-asking-or-working',
		'dockPillText',
		{ empty, one, two, working },
		results
	);
	record('shows-no-pill-when-nobody-is-asking-or-working', 'dockSummary', { empty, one }, [
		dockSummary(empty),
		dockSummary(one)
	]);
});
