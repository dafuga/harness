import { expect, test } from 'vitest';
import { homeQuotaUsage } from '../../../reports/src/lib/projects-sessions/hub-home/homeQuotaUsage';
import type { FleetQuotaUsageEntry } from '../../../../src/utils/projects-sessions/trackerQuotaUsage.types';

const now = 3_600_000;
const nodes = ['daniel-primary-mbp', 'harbor-mbp-2', 'dcnuc3'];

test('Home combines the most recent report from each host and identifies stale coverage', () => {
	const entries = [
		report(nodes[0], 20, now - 1000),
		report(nodes[0], 200, now - 2000),
		report(nodes[1], 5, now - 1000),
		report(nodes[2], 123, now - 700_000),
		report(nodes[2], 123, now + 500)
	];
	const result = homeQuotaUsage(entries, now);
	expect(result.coverage).toEqual(
		nodes.map((node, index) => ({
			node,
			state: index === 2 ? 'stale' : 'recent',
			sources: ['codex']
		}))
	);
	expect(result.hour.models).toEqual([
		{ model: 'Codex Sol', tokens: 25, weight: 25, unpricedTokens: 0 }
	]);
	expect(result.day.consumers).toEqual([
		{ itemId: 'c0nxdqvtqw', session: 'c0nxdqvtqw', tokens: 25, weight: 25, unpricedTokens: 0 }
	]);
});

function report(node: string, tokens: number, at: number): FleetQuotaUsageEntry {
	const total = { tokens, weight: tokens, unpricedTokens: 0 };
	const window = {
		models: [{ model: 'Codex Sol', ...total }],
		consumers: [{ itemId: 'c0nxdqvtqw', session: 'c0nxdqvtqw', ...total }]
	};
	return { node, usage: { at, sources: ['codex'], hour: window, day: window } };
}
