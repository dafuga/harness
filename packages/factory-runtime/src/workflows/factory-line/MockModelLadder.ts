// @harness-uid u_snzypx24d6
import type { FactoryAiLadderRung } from '../../validators/factory-spec/FactorySpec.types';
import type {
	MockLadderCallRecord,
	MockLadderHarness,
	MockLadderRungOutcome,
	MockLadderScript
} from './MockModelLadder.types';

function lookupOutcome(
	script: MockLadderScript,
	rung: FactoryAiLadderRung,
	rungIndex: number
): MockLadderRungOutcome | undefined {
	if (Array.isArray(script)) return script[rungIndex];
	const map = script as Readonly<Record<string, MockLadderRungOutcome>>;
	return map[`${rung.model}:${rung.effort}`] ?? map[rung.model] ?? map[String(rungIndex)];
}

/**
 * Deterministic, network-free mock caller for an AI model ladder.
 * Always reports 0 paid calls and records every rung tried.
 */
export function createMockLadderCaller(script: MockLadderScript): MockLadderHarness {
	const calls: MockLadderCallRecord[] = [];
	return {
		calls,
		paidCalls: () => 0,
		async call({ rung, rungIndex, prompt }) {
			const entry = lookupOutcome(script, rung, rungIndex);
			const costUsd = entry?.costUsd ?? 0;
			calls.push({
				rungIndex,
				model: rung.model,
				effort: rung.effort,
				prompt,
				mock: true,
				costUsd
			});
			if (entry?.error) {
				throw Object.assign(new Error(entry.error), {
					code: entry.errorCode ?? 'E_MOCK_RUNG_FAILED'
				});
			}
			return {
				model: rung.model,
				effort: rung.effort,
				costUsd,
				data: entry?.data ?? {},
				mock: true
			};
		}
	};
}
