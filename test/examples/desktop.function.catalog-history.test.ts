import type { ComponentManifest } from '../../src/lib/contracts';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

const { gitRead } = vi.hoisted(() => ({ gitRead: vi.fn() }));

vi.mock('../../packages/desktop/src/utils/projects-sessions/gitRead', () => ({ gitRead }));

import { catalogHistory } from '../../packages/desktop/src/services/projects-sessions/project-session-service/catalog-service/catalogHistory';

const manifest = (source: string[], documentation?: string): ComponentManifest => ({
	schemaVersion: 1,
	id: 'desktop.function.catalog-history',
	kind: 'function',
	title: 'Catalog history',
	responsibility: 'Reads catalog source history',
	responsibilityOrigin: 'declared',
	status: 'active',
	...(documentation ? { documentation } : {}),
	owns: { source, symbols: ['catalogHistory'] },
	contract: { origin: 'declared', inputs: [], outputs: [], errors: [] },
	dependencies: [],
	runtime: {
		kind: 'module',
		entry: 'catalogHistory.ts',
		targets: [{ kind: 'module', entry: 'catalogHistory.ts' }]
	},
	scenarios: [],
	budgets: { size: 'frozen', complexity: 'frozen', performance: [] }
});

test('Returns an empty history for a unit with no paths', async () => {
	const unit = manifest([]);
	const output = await catalogHistory('/workspace/project', 'HEAD', unit);
	expect(output).toEqual([]);
	expect(gitRead).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'desktop.function.catalog-history',
			symbol: 'catalogHistory',
			state: 'returns-an-empty-history-for-a-unit-with-no-paths',
			evidence: 'examples-cases',
			file: 'returns-an-empty-history-for-a-unit-with-no-paths.json'
		},
		[
			{
				name: 'unit has no source or documentation paths',
				input: { root: '/workspace/project', revision: 'HEAD', unit },
				output
			}
		]
	);
});

test('Reads only commits that affected the unit', async () => {
	gitRead.mockResolvedValue('');
	const unit = manifest(['src/owned.ts'], 'docs/owned.md');
	const input = { root: '/workspace/project', revision: 'release-1', unit };
	const output = await catalogHistory(input.root, input.revision, unit);
	expect(gitRead).toHaveBeenCalledWith(input.root, [
		'log',
		'-100',
		'--format=%H%x00%aI%x00%s',
		'release-1',
		'--',
		'src/owned.ts',
		'docs/owned.md'
	]);
	expect(output).toEqual([]);
	recordExampleCases(
		{
			unitId: 'desktop.function.catalog-history',
			symbol: 'catalogHistory',
			state: 'reads-only-commits-that-affected-the-unit',
			evidence: 'examples-cases',
			file: 'reads-only-commits-that-affected-the-unit.json'
		},
		[{ name: 'query is limited to the unit paths and 100 commits', input, output }]
	);
});

test('Projects Git rows into stable history entry fields', async () => {
	gitRead.mockResolvedValue(
		[
			[
				'0123456789abcdef0123456789abcdef01234567',
				'2026-11-13T09:14:22+00:00',
				'Refine catalog history service'
			].join('\0'),
			[
				'abcdef0123456789abcdef0123456789abcdef01',
				'2026-11-12T08:00:00+00:00',
				'Track docs update'
			].join('\0')
		].join('\n')
	);
	const unit = manifest(['src/owned.ts']);
	const input = { root: '/workspace/project', revision: 'HEAD', unit };
	const output = await catalogHistory(input.root, input.revision, unit);
	expect(output).toEqual([
		{
			id: '0123456789abcdef0123456789abcdef01234567',
			at: '2026-11-13T09:14:22+00:00',
			kind: 'commit',
			title: 'Refine catalog history service',
			detail: 'Source changed. Verification is recorded separately.',
			commit: '0123456789abcdef0123456789abcdef01234567',
			version: null
		},
		{
			id: 'abcdef0123456789abcdef0123456789abcdef01',
			at: '2026-11-12T08:00:00+00:00',
			kind: 'commit',
			title: 'Track docs update',
			detail: 'Source changed. Verification is recorded separately.',
			commit: 'abcdef0123456789abcdef0123456789abcdef01',
			version: null
		}
	]);
	recordExampleCases(
		{
			unitId: 'desktop.function.catalog-history',
			symbol: 'catalogHistory',
			state: 'projects-git-rows-into-stable-history-entry-fields',
			evidence: 'examples-cases',
			file: 'projects-git-rows-into-stable-history-entry-fields.json'
		},
		[{ name: 'Git rows preserve order and project stable entry fields', input, output }]
	);
});
