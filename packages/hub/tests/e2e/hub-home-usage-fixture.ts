import type { HomeSubscription } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import type { FleetQuotaUsageEntry } from '../../../../src/utils/projects-sessions/trackerQuotaUsage.types';

const total = (tokens: number, weight: number) => ({ tokens, weight, unpricedTokens: 0 });

/** Made-up subscription readings for the line above the counts. */
export const usageQuota = (now: number): HomeSubscription[] =>
	(['claude', 'codex'] as const).map((provider) => ({
		id: provider,
		provider,
		plan: 'Max',
		account: 'sample@example.com',
		readAt: new Date(now - 60_000).toISOString(),
		limits: [
			['5-hour limit', 62],
			['Weekly limit', provider === 'claude' ? 41 : 73]
		].map(([label, left]) => ({
			id: String(label),
			label: String(label),
			left: Number(left),
			resetsAt: new Date(now + 3_600_000).toISOString()
		})),
		credits: null,
		history: [],
		agents: []
	}));

/** Two computers with made-up counts; the third reports nothing. */
export function usageReports(now: number, itemId: string): FleetQuotaUsageEntry[] {
	const consumers = [
		{ session: 'aaaaaaaaaaaa', itemId, ...total(4_200_000, 60) },
		{ session: 'bbbbbbbbbbbb', ...total(900_000, 15) }
	];
	const hour = {
		models: [{ model: 'Claude Opus', ...total(4_200_000, 75) }],
		consumers
	};
	const day = {
		models: [
			{ model: 'Claude Opus', ...total(38_400_000, 610) },
			{ model: 'Claude Fable', ...total(6_100_000, 240) }
		],
		consumers: [
			{ session: 'aaaaaaaaaaaa', itemId, ...total(31_000_000, 520) },
			{ session: 'bbbbbbbbbbbb', ...total(8_000_000, 180) }
		]
	};
	const codex = {
		models: [{ model: 'Codex Sol', ...total(1_300_000, 25) }],
		consumers: [{ session: 'cccccccccccc', ...total(1_300_000, 25) }]
	};
	const codexDay = {
		...codex,
		models: [...codex.models, { model: 'Claude Haiku', ...total(210_000, 1) }]
	};
	return [
		{ node: 'daniel-primary-mbp', usage: { at: now - 60_000, sources: ['claude'], hour, day } },
		{
			node: 'harbor-mbp-2',
			usage: { at: now - 90_000, sources: ['codex'], hour: codex, day: codexDay }
		}
	];
}
