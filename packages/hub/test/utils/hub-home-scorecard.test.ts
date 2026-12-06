import { describe, expect, it } from 'vitest';
import { parseLinkedHome } from '../../src/routes/api/hub-home/homeLivePayload';
import { mockModelScorecard } from '../../../../src/utils/agents-providers/modelScorecardMock';

describe('Hub Home modelScorecard payload', () => {
	it('preserves valid modelScorecard in parseLinkedHome and drops malformed scorecard safely', () => {
		const base = {
			at: '2026-12-06T11:00:00.000Z',
			overview: { status: 'unavailable' },
			agents: [],
			openAsks: [],
			plans: [],
			scheduled: [],
			providers: { quota: [], routines: [] }
		};
		const scorecard = mockModelScorecard(Date.parse('2026-12-06T11:00:00.000Z'));
		const parsed = parseLinkedHome({ ...base, modelScorecard: scorecard }) as Record<
			string,
			unknown
		>;
		expect(parsed.modelScorecard).toBeDefined();

		const dropped = parseLinkedHome({ ...base, modelScorecard: { broken: true } }) as Record<
			string,
			unknown
		>;
		expect(dropped.modelScorecard).toBeUndefined();
	});
});
