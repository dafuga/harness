import { expect, test } from 'vitest';
import { projectPartsReadInput } from '../../src/lib/projects-sessions/hub-home/homeReadInputs';
import { readProjectParts } from '../../src/lib/projects-sessions/hub-home/readProjectParts';
import type { HomeProjectPartsSource } from '../../src/lib/projects-sessions/hub-home/homeReads.types';

const now = () => Date.UTC(2026, 11, 26, 12, 0, 0);

const sampleSources: HomeProjectPartsSource[] = [
	{
		id: 'zeta',
		name: 'Zeta App',
		branch: 'main',
		commit: '1111111111111111111111111111111111111111',
		changedAt: '2026-12-25T10:00:00.000Z',
		parts: [
			{
				id: 'ZetaHome',
				title: 'Zeta Home',
				category: 'Pages',
				status: 'verified',
				summary: 'Main landing page.'
			}
		]
	},
	{
		id: 'harness',
		name: 'Harness',
		branch: 'main',
		commit: '2222222222222222222222222222222222222222',
		changedAt: '2026-12-26T09:30:00.000Z',
		parts: [
			{
				id: 'ProjectsPage',
				title: 'Projects Page',
				category: 'Pages',
				status: 'Live',
				summary: 'Lists projects and parts.',
				version: 'v1'
			},
			{
				id: 'ExplorerFactory',
				title: 'Explorer Factory',
				category: 'Factories',
				status: 'Complete',
				summary: 'Reads live project parts.'
			}
		]
	}
];

test('projectPartsReadInput accepts version-only and exact projectId, rejecting traversal or extra keys', () => {
	expect(projectPartsReadInput.safeParse({ version: 1 }).success).toBe(true);
	expect(projectPartsReadInput.safeParse({ version: 1, projectId: 'harness-1_a.b' }).success).toBe(
		true
	);
	expect(projectPartsReadInput.safeParse({ version: 1, projectId: '../secret' }).success).toBe(
		false
	);
	expect(projectPartsReadInput.safeParse({ version: 1, extra: true }).success).toBe(false);
});

test('readProjectParts returns unavailable when sources cannot be read', async () => {
	const result = await readProjectParts({ sources: async () => null, now });
	expect(result).toEqual({ status: 'unavailable' });
});

test('readProjectParts sorts projects by name, picks newest changedAt, and omits extra fields', async () => {
	const result = await readProjectParts({ sources: async () => sampleSources, now });
	expect(result).toEqual({
		status: 'ready',
		readAt: '2026-12-26T12:00:00.000Z',
		changedAt: '2026-12-26T09:30:00.000Z',
		total: 2,
		projects: [
			{
				id: 'harness',
				name: 'Harness',
				branch: 'main',
				commit: '2222222222222222222222222222222222222222',
				parts: [
					{
						id: 'ProjectsPage',
						title: 'Projects Page',
						category: 'Pages',
						status: 'Live',
						summary: 'Lists projects and parts.',
						version: 'v1'
					},
					{
						id: 'ExplorerFactory',
						title: 'Explorer Factory',
						category: 'Factories',
						status: 'Complete',
						summary: 'Reads live project parts.'
					}
				]
			},
			{
				id: 'zeta',
				name: 'Zeta App',
				branch: 'main',
				commit: '1111111111111111111111111111111111111111',
				parts: [
					{
						id: 'ZetaHome',
						title: 'Zeta Home',
						category: 'Pages',
						status: 'verified',
						summary: 'Main landing page.'
					}
				]
			}
		]
	});
});

test('readProjectParts filters to one project when projectId is supplied', async () => {
	const result = await readProjectParts(
		{ sources: async () => sampleSources, now },
		{ projectId: 'zeta' }
	);
	expect(result).toMatchObject({
		status: 'ready',
		total: 1,
		changedAt: '2026-12-25T10:00:00.000Z',
		projects: [{ id: 'zeta', name: 'Zeta App' }]
	});
});
