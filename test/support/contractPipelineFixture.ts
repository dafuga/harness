import { setTimeout } from 'node:timers/promises';
import { expect, vi } from 'vitest';
import { SonnetCallTimeout } from '../../scripts/contract-pipeline/modelCalls';
import type {
	ModuleMap,
	PipelineAdapters,
	Shape,
	WriterWork
} from '../../scripts/contract-pipeline/pipeline.types';

export const score = 'function.execution-runtimes-score-resource-host';
export const rank = 'function.execution-runtimes-rank-resource-placement';
export const clock = 'function.projects-sessions-next-tracker-clock';
export const shape: Shape = {
	name: 'scoreResourceHost',
	parameters: [{ name: 'host', type: 'ResourceHost' }],
	returns: 'ResourceHostScore',
	events: []
};
export const changed = { ...shape, returns: 'PlacementScore' };

export function mockPipeline(mode: string, map: ModuleMap) {
	let active = 0;
	let peak = 0;
	const draftsBySession = new Map<string, string>();
	let stalled = false;
	const sessions: string[] = [];
	const sharedPrefixes: string[] = [];
	const peer = vi.fn<PipelineAdapters['peer']>().mockResolvedValue();
	const io: PipelineAdapters = {
		peer,
		report: () => undefined,
		async model(request) {
			const { stage, unit, sharedPromptFile } = request;
			if (sharedPromptFile) sharedPrefixes.push(sharedPromptFile);
			const label = unit ? stage + ':' + unit : stage;
			sessions.push('start:' + label);
			peak = Math.max(peak, ++active);
			try {
				if (stage === 'write') await setTimeout(unit === clock ? 60 : 10);
				if (mode === 'stall' && stage === 'write' && unit === score && !stalled) {
					stalled = true;
					throw new SonnetCallTimeout('MOCK bounded model timeout.');
				}
				return mockModelResponse(mode, map, request, {
					sequence: sessions.length,
					draftsBySession
				});
			} finally {
				sessions.push('end:' + label);
				active--;
			}
		}
	};
	return { io, peer, sessions, sharedPrefixes, peak: () => peak };
}

function mockModelResponse(
	mode: string,
	map: ModuleMap,
	{ stage, unit, prompt, resume }: Parameters<PipelineAdapters['model']>[0],
	{ sequence, draftsBySession }: { sequence: number; draftsBySession: Map<string, string> }
) {
	const sessionId = stage === 'write' ? 'mock-' + sequence : resume;
	if (stage === 'write') draftsBySession.set(sessionId!, prompt);
	const data =
		stage === 'self-review'
			? mockReview(mode, map, { unit, prompt }, draftsBySession.get(sessionId!))
			: response(stage, mode, prompt, map);
	const initial =
		stage === 'write'
			? { changes: 'drafts' in data ? data.drafts : [{ id: unit, draft: data }] }
			: data;
	return { data: initial, costUsd: 0, sessionId, model: 'claude-sonnet-5-5' };
}

function mockReview(
	mode: string,
	map: ModuleMap,
	{ unit, prompt }: { unit?: string; prompt: string },
	original: string | undefined
) {
	expect(original).toBeDefined();
	if (mode !== 'repair' || !prompt.includes('uses must match')) return { changes: [] };
	const corrected = original + '\nCorrect this exact checker error: ' + shape.returns;
	return { changes: [{ id: unit, draft: response('write', mode, corrected, map) }] };
}

function response(stage: string, mode: string, prompt: string, map: ModuleMap) {
	if (stage === 'plan')
		return prompt.includes('roster ordinal')
			? { roles: map.modules.map(({ responsibility }, ordinal) => ({ ordinal, responsibility })) }
			: map;
	if (stage === 'arbitrate')
		return { decisions: [{ request: 0, approved: true, reason: 'MOCK approved need.' }] };
	if (stage === 'shape') return { shapes: [prompt.includes('"approved":[]') ? shape : changed] };
	const feedback = '\nCorrect this exact checker error: ';
	const [source, error] = prompt.split(feedback);
	if (mode === 'batch') {
		const { modules } = JSON.parse(source.split('Evidence (JSON):\n')[1]) as {
			modules: { work: WriterWork; existing?: unknown }[];
		};
		expect(modules.every(({ existing }) => existing === undefined)).toBe(true);
		return {
			drafts: modules
				.reverse()
				.map(({ work }) => ({ id: work.unit.id, draft: draft(work, 'pass') }))
		};
	}
	const clean = source.split('\nRepair the reviewer finding: ')[0];
	const { work } = JSON.parse(clean.split('Evidence (JSON):\n')[1]) as { work: WriterWork };
	if (error)
		expect(error).toContain(
			mode === 'repair'
				? shape.returns
				: mode === 'quality-gap'
					? 'behavior checklist'
					: '"missing"'
		);
	return draft(work, work.unit.id === rank ? mode : 'pass', error);
}

function draft(work: WriterWork, mode: string, error?: string) {
	const use = mode === 'repair' && !error ? [{ owner: score, shape: changed }] : work.uses;
	const rankWantsChange = mode === 'change' && work.canRequestChanges;
	const badState = mode === 'missing-state';
	return {
		contract: {
			responsibility: work.unit.responsibility,
			inputs: [],
			outputs: [{ name: 'result', type: 'number', description: 'Computed score.' }],
			errors: []
		},
		behavior:
			mode === 'quality-gap'
				? undefined
				: {
						errors: 'Thrown failures are propagated from the bound operation.',
						defaults: 'The caller supplies the input before calling.',
						normalization: 'The value is interpreted according to its type.',
						deduplication: 'Each supplied value is considered once.',
						dependencies: 'The registered owner provides the planned binding.'
					},
		provides: work.provides,
		uses: use,
		states: [{ id: 'ready', description: 'A valid request was handled.' }],
		rules: ['Preserve source behavior.'],
		exampleTests: [
			{
				title: 'Result',
				state: badState ? 'missing' : 'ready',
				arrange: 'A valid request',
				assert: 'A result returned'
			}
		],
		requests: rankWantsChange
			? [{ owner: score, shape: changed, reason: 'Use the new result type.' }]
			: []
	};
}

export const samplePlan = {
	modules: [{ id: 'example.unit', responsibility: 'Format an example.', dependencies: [] }]
};
export const samplePlanUsage = { input_tokens: 43, output_tokens: 19, cache_read_input_tokens: 7 };
