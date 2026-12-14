import { describe, expect, test } from 'vitest';
import { parseLinkedOpenAsks } from '../packages/hub/src/routes/api/hub-home/linkedReadPayload';
import { readOpenAsks } from '../packages/reports/src/lib/projects-sessions/hub-home/readOpenAsks';
import { homeReadVersion } from '../packages/remote/src/models/networking-security/RemoteValues';
import type { TrackerItemRecord } from '../packages/reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';

function makeSyntheticAskItem(id: string, confirm?: 'deploy' | 'money' | 'secret'): TrackerItemRecord {
	return {
		id,
		title: `Synthetic ${confirm ?? 'normal'} decision`,
		status: 'in_progress',
		needs_daniel: true,
		resolved: false,
		agent: 'Sample Builder',
		question: `Confirm synthetic ${confirm ?? 'normal'} choice?`,
		confirm,
		options: [
			{ label: 'Approve', effect: 'Proceeds with synthetic action', recommended: true },
			{ label: 'Hold', effect: 'Keeps synthetic state unchanged' }
		],
		updated_at: '2026-12-14T10:12:00.000Z',
		updatedAt: '2026-12-14T10:12:00.000Z',
		createdAt: '2026-12-14T10:00:00.000Z'
	} as unknown as TrackerItemRecord;
}

describe('first-real-page homeOpenAsks Mac producer -> parseLinkedOpenAsks parity', () => {
	test('actual readOpenAsks + homeReadVersion wire payload parses cleanly with 0 unreadable for normal + deploy/money/secret confirms', async () => {
		const items: TrackerItemRecord[] = [
			makeSyntheticAskItem('syn-normal'),
			makeSyntheticAskItem('syn-deploy', 'deploy'),
			makeSyntheticAskItem('syn-money', 'money'),
			makeSyntheticAskItem('syn-secret', 'secret')
		];
		const macRes = await readOpenAsks({
			items: async () => items,
			now: () => Date.parse('2026-12-14T10:15:00.000Z')
		});
		expect(macRes.status).toBe('ready');
		const wire = { version: homeReadVersion, ...macRes };
		expect('unreadable' in wire).toBe(false);

		const parsed = parseLinkedOpenAsks(wire);
		expect(parsed).not.toBeNull();
		expect(parsed!.unreadable).toBe(0);
		expect(parsed!.total).toBe(4);
		expect(parsed!.asks.map((a) => [a.itemId, a.agentId, a.agentName, a.confirm])).toEqual([
			['syn-deploy', 'Sample Builder', 'Sample Builder', 'deploy'],
			['syn-money', 'Sample Builder', 'Sample Builder', 'money'],
			['syn-normal', 'Sample Builder', 'Sample Builder', undefined],
			['syn-secret', 'Sample Builder', 'Sample Builder', 'secret']
		]);
	});
});
