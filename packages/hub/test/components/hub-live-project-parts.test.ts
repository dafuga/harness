import { expect, test } from 'vitest';
import type { ProjectSummary } from 'collaboration';
import { catalogParts } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
import type { HomeProjectPartsRead } from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import {
	liveProjectSnapshot,
	mergeLiveProjectParts
} from '../../src/components/projects-sessions/HubHome.liveProjectParts';

const liveRead: HomeProjectPartsRead = {
	readAt: '2026-12-26T12:00:00.000Z',
	changedAt: '2026-12-26T11:30:00.000Z',
	total: 1,
	projects: [
		{
			id: 'local-harness',
			name: 'Harness',
			branch: 'main',
			commit: 'abcdef1234567890abcdef1234567890abcdef12',
			parts: [
				{
					id: 'ProjectsPage',
					title: 'Projects Page',
					category: 'Pages',
					status: 'verified',
					summary: 'Shows live project parts.',
					version: 'v2'
				},
				{
					id: 'PartCard',
					title: 'Part Card',
					category: 'Components',
					status: 'Planned',
					summary: 'Displays one part.'
				},
				{
					id: 'ExplorerFactory',
					title: 'Explorer Factory',
					category: 'Factories',
					status: 'Complete',
					summary: 'Builds live project catalog.'
				}
			]
		}
	]
};

test('converts live project parts into a read-only snapshot readable by catalogParts', () => {
	const snapshot = liveProjectSnapshot(liveRead.projects[0]);
	expect(snapshot.writable).toBe(false);
	expect(snapshot.project.root).toBe('');
	expect(catalogParts(snapshot)).toEqual([
		{
			id: 'ProjectsPage',
			branch: 'main',
			commit: 'abcdef1234567890abcdef1234567890abcdef12',
			pageSpeed: undefined,
			version: 'v2',
			title: 'Projects Page',
			category: 'Pages',
			status: 'verified',
			summary: 'Shows live project parts.'
		},
		{
			id: 'PartCard',
			branch: 'main',
			commit: 'abcdef1234567890abcdef1234567890abcdef12',
			pageSpeed: undefined,
			version: undefined,
			title: 'Part Card',
			category: 'Components',
			status: 'Planned',
			summary: 'Displays one part.'
		},
		{
			id: 'ExplorerFactory',
			branch: 'main',
			commit: 'abcdef1234567890abcdef1234567890abcdef12',
			pageSpeed: undefined,
			version: undefined,
			title: 'Explorer Factory',
			category: 'Factories',
			status: 'verified',
			summary: 'Builds live project catalog.'
		}
	]);
});

test('merges live local projects with shared projects and falls back cleanly when live is null', () => {
	const shared: ProjectSummary[] = [
		{
			id: 'shared-1',
			name: 'Shared App',
			role: 'owner',
			ownerId: 'actor-1',
			createdAt: '2026-12-01T00:00:00.000Z',
			sourceRepository: {
				id: 1,
				owner: 'dafuga',
				name: 'shared',
				private: true,
				installationId: 1
			}
		}
	];
	expect(mergeLiveProjectParts(shared, null, 'actor-1')).toEqual({
		list: shared,
		snapshots: {},
		liveOnlyIds: []
	});
	const merged = mergeLiveProjectParts(shared, liveRead, 'actor-1');
	expect(merged.list?.map((p) => p.id)).toEqual(['shared-1', 'local-harness']);
	expect(merged.liveOnlyIds).toEqual(['local-harness']);
	expect(merged.snapshots['local-harness']?.entities).toHaveLength(3);
});
