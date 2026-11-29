import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { designPrompt } from '../../packages/desktop/src/utils/planning-collaboration/designPrompt';
import type { RunContext } from '../../packages/desktop/src/models/development-tooling/RunContext.types';
import type { EntityDetail } from '../../packages/desktop/src/models/development-tooling/DesktopEntity.types';
import type { PlanningPort } from '../../packages/desktop/src/models/planning-collaboration/PlanningPort.types';
import { ProjectSessionService } from '../../packages/desktop/src/services/projects-sessions/project-session-service/ProjectSessionService';

function failIfUsed(): Promise<never> {
	return Promise.reject(new Error('Unused design prompt collaborator was invoked'));
}

function makePlanning(): PlanningPort {
	return {
		plans: failIfUsed,
		createPlan: failIfUsed,
		addDesign: failIfUsed,
		openThread: failIfUsed,
		messages: failIfUsed,
		appendMessage: failIfUsed,
		approve: failIfUsed,
		image: failIfUsed,
		images: failIfUsed,
		history: failIfUsed
	};
}

function makeEntity(title: string, threads: EntityDetail['threads']): EntityDetail {
	return {
		id: 'entity-1',
		category: 'components',
		kind: 'component',
		title,
		summary: '',
		changed: false,
		planned: false,
		hasPlan: false,
		lifecycle: null,
		verification: 'unknown',
		verificationNote: '',
		latestVersion: null,
		approvedVersion: null,
		threadCount: threads.length,
		thumbnail: null,
		contract: { inputs: [], outputs: [], errors: [], hash: null },
		relationships: [],
		versions: [],
		threads,
		history: [],
		sources: [],
		size: { available: false, text: '' },
		performance: { available: false, text: '' }
	};
}

function makeRunner(calls: { model: number; renderer: number }): RunContext['runner'] {
	const run = async (): Promise<never> => {
		calls.model += 1;
		return failIfUsed();
	};
	return { discover: run, run };
}

function makeContext(
	title: string,
	threadId: string,
	threads: EntityDetail['threads']
): { context: RunContext; calls: { model: number; renderer: number } } {
	const calls = { model: 0, renderer: 0 };
	const entity = makeEntity(title, threads);
	const renderCall = async (): Promise<never> => {
		calls.renderer += 1;
		return failIfUsed();
	};
	const context: RunContext = {
		id: 'run-1',
		request: {
			mode: 'plan',
			provider: 'codex',
			model: 'fixture-model',
			effort: null,
			entityId: entity.id,
			threadId,
			text: '',
			approval: null
		},
		session: new ProjectSessionService(),
		root: '/synthetic/project',
		revision: { branch: 'main', commit: 'commit-1', tip: 'commit-1', atTip: true },
		entity,
		planning: makePlanning(),
		runner: makeRunner(calls),
		renderMockups: renderCall,
		signal: new AbortController().signal,
		emit: () => undefined
	};
	return { context, calls };
}

test('Uses the default context without a matching thread', () => {
	const { context } = makeContext('Fictional Switch', 'missing-thread', []);
	const feedback = 'Add a compact loading state.';
	const actual = designPrompt(context, feedback);
	expect(actual).toContain('Entity: Fictional Switch. State: default. Viewport: desktop.');
	expect(actual).toContain('Focus on normalized rectangle whole image;');
	recordExampleCases(
		{
			unitId: 'desktop.function.design-prompt',
			symbol: 'designPrompt',
			state: 'uses-the-default-context-without-a-matching-thread',
			evidence: 'examples-cases',
			file: 'uses-the-default-context-without-a-matching-thread.json'
		},
		[
			{
				name: 'fictional entity with no thread match',
				input: { entityTitle: 'Fictional Switch', threadId: 'missing-thread', feedback },
				output: actual
			}
		]
	);
});

test('Includes the selected thread and its normalized region', () => {
	const region = { x: 0.125, y: 0.25, width: 0.5, height: 0.375 };
	const { context } = makeContext('Fictional Switch', 'thread-2', [
		{
			id: 'thread-2',
			pin: 1,
			version: null,
			imageSha256: null,
			state: 'loading',
			viewport: 'mobile',
			region,
			messageCount: 1
		}
	]);
	const feedback = 'Keep the primary action visible at narrow widths.';
	const actual = designPrompt(context, feedback);
	expect(actual).toContain('Entity: Fictional Switch. State: loading. Viewport: mobile.');
	expect(actual).toContain(`Focus on normalized rectangle ${JSON.stringify(region)};`);
	expect(actual).toContain(`preserve the other design decisions.\n${feedback}`);
	recordExampleCases(
		{
			unitId: 'desktop.function.design-prompt',
			symbol: 'designPrompt',
			state: 'includes-the-selected-thread-and-its-normalized-region',
			evidence: 'examples-cases',
			file: 'includes-the-selected-thread-and-its-normalized-region.json'
		},
		[
			{
				name: 'matching mobile thread with a normalized rectangle',
				input: {
					entityTitle: 'Fictional Switch',
					threadId: 'thread-2',
					thread: { state: 'loading', viewport: 'mobile', region },
					feedback
				},
				output: actual
			}
		]
	);
});

test('Preserves the full feedback at the end of the prompt', () => {
	const feedback = 'Keep the header calm.\nAdd a clear retry action, please!';
	const { context, calls } = makeContext('Fictional Switch', 'missing-thread', []);
	const actual = designPrompt(context, feedback);
	expect(actual.endsWith(feedback)).toBe(true);
	expect(calls).toEqual({ model: 0, renderer: 0 });
	recordExampleCases(
		{
			unitId: 'desktop.function.design-prompt',
			symbol: 'designPrompt',
			state: 'preserves-the-full-feedback-at-the-end-of-the-prompt',
			evidence: 'examples-cases',
			file: 'preserves-the-full-feedback-at-the-end-of-the-prompt.json'
		},
		[
			{
				name: 'multiline feedback is appended verbatim without invoking collaborators',
				input: { entityTitle: 'Fictional Switch', threadId: 'missing-thread', feedback },
				output: actual
			}
		]
	);
});
