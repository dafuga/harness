// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import type { BuildStageAdapter, BuildStage, BuildRequest } from './buildStages.types';

const fixtures = {
	inventory: ['inventory script', 'Resolved the fixture inventory'],
	design: ['design fixture', 'Prepared fixture design for review'],
	review: ['tracker fixture', 'Accepted the mock review'],
	contracts: ['contract fixture', 'Mapped fixture units and contracts'],
	'check-data': ['example fixture', 'Produced fixture examples'],
	code: ['implementation fixture', 'Returned fixture implementation'],
	tester: ['shared tester fixture', 'All fixture rows decided and passing'],
	e2e: ['journey fixture', 'Reached fixture journey markers'],
	video: ['video fixture', 'Verified fixture walkthrough markers']
} as const;

const failures: Record<string, [BuildStage, string]> = {
	'invalid-design': ['design', 'Design is missing its artboards'],
	'review-rejected': ['review', 'Design changes requested'],
	'contract-timeout': ['contracts', 'Contract session timed out'],
	'unproven-row': ['check-data', 'Example remains unproven after fallback'],
	'undecided-row': ['tester', 'The shared tester could not judge the row'],
	'e2e-failure': ['e2e', 'Journey assertion failed'],
	'budget-stop': ['contracts', 'Next call exceeds the fixture budget'],
	'missing-video-marker': ['video', 'Walkthrough marker missing']
};

export function mockStageAdapter(scenario: string): BuildStageAdapter {
	const failure = Object.hasOwn(failures, scenario) ? failures[scenario] : undefined;
	if (!failure && !['success', 'build-escalation'].includes(scenario))
		throw new ExpectedCliError('Unknown mock scenario.');
	return {
		run(stage: BuildStage, request: BuildRequest) {
			const start = performance.now();
			const [actor, detail] = fixtures[stage];
			const failed = failure?.[0] === stage;
			const escalated = scenario === 'build-escalation' && stage === 'code';
			return {
				stage,
				actor: `MOCK ${escalated ? 'fallback implementation fixture' : actor}`,
				result: failed ? 'fail' : 'pass',
				costUsd: 0,
				minutes: (performance.now() - start) / 60_000,
				detail: `MOCK ${request.kind}: ${failed ? failure[1] : detail}`
			};
		}
	};
}
