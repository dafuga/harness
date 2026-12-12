import { symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { prepareUiTargets } from '../src/commands/development-tooling/factory-command/factoryRunUiTargets';
import { withTempRepo } from './support/temporary';
import {
	projectNavigation,
	chain,
	example,
	imported,
	invalidSource,
	pinned,
	shapes,
	sources,
	write
} from './support/uiTargetDependencies';

test.each(shapes)(
	'retains exact %s dependencies as evidence without expanding the wave',
	async (_, components, deps) => {
		await withTempRepo((repo) => {
			const approved = example(repo, components, deps);
			const request = pinned(repo, approved);
			write(repo, sources.entryPath, '<p>uncommitted substitution</p>');
			const { prepared, judgeRows } = prepareUiTargets(repo.root, request);
			expect(prepared.map((r) => r.part)).toEqual(approved.parts);
			expect(prepared.map((r) => r.path)).toEqual([
				...approved.applicationScope.targetPaths,
				approved.shared[0].path
			]);
			expect(judgeRows).toEqual(prepared.map((r) => ({ ...r, status: 'pending-review' })));
			for (const [i, row] of prepared.entries())
				expect(row.sharedDependencies).toEqual(deps[i] ?? []);
			expect(repo.git('status', '--porcelain')).toBe('M ' + sources.entryPath);
		});
	}
);
test('a remaining target can reference a planned sibling without re-adding its file', async () => {
	await withTempRepo((repo) => {
		const plan = example(repo, ['Page', 'Tile'], [['Tile']]);
		const request = pinned(repo, plan);
		const result = prepareUiTargets(repo.root, {
			...request,
			plan: { ...request.plan, plannedParts: plan.parts, parts: ['part-0'] }
		});
		expect(result.prepared).toEqual([
			expect.objectContaining({ part: 'part-0', sharedDependencies: ['Tile'] })
		]);
	});
});
const bad = expect.objectContaining({ code: 'INVALID_BUILD_REQUEST' });
const wrong: [string, (p: ReturnType<typeof example>) => void][] = [
	[
		'unknown',
		(p) => {
			p.sections[0].sharedDependencies = ['Elsewhere'];
		}
	],
	[
		'ambiguous name',
		(p) => {
			p.sections[2].componentName = 'Tile';
		}
	],
	[
		'missing scope path',
		(p) => {
			p.applicationScope.targetPaths.pop();
		}
	],
	[
		'unrelated root',
		(p) => {
			p.applicationScope.appRoot = 'packages/other/src';
		}
	],
	[
		'different filename',
		(p) => {
			p.sections[1].path = 'packages/sample/src/Other.svelte';
		}
	],
	[
		'self',
		(p) => {
			p.sections[0].sharedDependencies = ['Page'];
		}
	],
	[
		'ambiguous shared name',
		(p) => {
			p.sections[1].componentName = 'Frame';
			p.sections[0].sharedDependencies = ['Frame'];
		}
	],
	[
		'escaping target',
		(p) => {
			p.sections[1].path = 'packages/sample/src/../Tile.svelte';
		}
	],
	[
		'unscoped target',
		(p) => {
			p.sections[1].path = p.applicationScope.targetPaths[1] = 'packages/other/src/Tile.svelte';
		}
	]
];
test.each(wrong)(
	'rejects %s even if the invalid sibling is not in this wave',
	async (_, change) => {
		await withTempRepo((repo) => {
			const plan = example(repo, ['Page', 'Tile', 'Other'], [['Tile']]);
			change(plan);
			const req = pinned(repo, plan);
			expect(() =>
				prepareUiTargets(repo.root, {
					...req,
					plan: { ...req.plan, plannedParts: plan.parts, parts: ['part-0'] }
				})
			).toThrowError(bad);
		});
	}
);
const unsafe: [
	string,
	(r: Parameters<typeof example>[0], p: ReturnType<typeof example>) => void
][] = [
	['absent source', (r) => unlinkSync(join(r.root, sources.shell))],
	['duplicate source', (r) => write(r, 'packages/other/src/Shell.svelte', '<p/>')],
	['unrelated component', (r) => write(r, sources.workspace, '<p>Shell</p>')],
	['wrong import', (r) => write(r, sources.workspace, imported('Shell', './Other.svelte'))],
	[
		'unused import',
		(r) =>
			write(
				r,
				sources.workspace,
				'<script>import Shell from "./Shell.svelte";</script><!-- <Shell /> -->'
			)
	],
	['missing route mount', (r) => write(r, sources.routePath, '<p>Entry</p>')],
	[
		'escaped source',
		(r) => write(r, sources.workspace, imported('Shell', '../../library/src/Shell.svelte'))
	],
	['absolute import', (r) => write(r, sources.workspace, imported('Shell', '/' + sources.shell))],
	[
		'alias substitution',
		(r) => write(r, sources.config, "export default {kit:{alias:{$libapp:'../other/src'}}}")
	],
	[
		'dynamic alias',
		(r) => write(r, sources.config, 'export default {kit:{alias:{$libapp:pick()}}}')
	],
	['type-only reference', (r) => write(r, sources.workspace, invalidSource.typeOnly)],
	['duplicate alias', (r) => write(r, sources.config, invalidSource.duplicateAlias)],
	[
		'unlisted mount',
		(_, p) => {
			p.applicationScope.mount = p.integration.mount = 'Entry via Workspace';
		}
	],
	[
		'linked source',
		(r) => {
			unlinkSync(join(r.root, sources.shell));
			symlinkSync('Workspace.svelte', join(r.root, sources.shell));
		}
	],
	[
		'unrelated view',
		(_, p) => {
			p.integration.viewPath = p.sections[1].path;
		}
	],
	[
		'mismatched scope',
		(_, p) => {
			p.applicationScope.entryPath = sources.shell;
		}
	],
	[
		'unknown entry',
		(_, p) => {
			p.sections[0].sharedDependencies = ['Entry', 'Unknown'];
		}
	],
	[
		'missing intermediate',
		(_, p) => {
			p.sections[0].sharedDependencies = ['Entry', 'Shell'];
		}
	],
	[
		'unrelated dependency',
		(r, p) => {
			write(r, 'packages/library/src/Other.svelte', '<p/>');
			p.sections[0].sharedDependencies = [...chain, 'Other'];
		}
	]
];
test.each(unsafe)('rejects %s in a committed app chain', async (_, change) => {
	await withTempRepo((repo) => {
		const plan = example(repo, ['View', 'List'], [chain]);
		change(repo, plan);
		const req = pinned(repo, plan);
		expect(() => prepareUiTargets(repo.root, req)).toThrowError(bad);
	});
});
test.each(['valid', 'ambiguous', 'changed', 'missing', 'unknown'])(
	'ProjectDetail navigation %s',
	async (variant) => {
		await withTempRepo((repo) => {
			const request = projectNavigation(repo, variant);
			const prepare = () => prepareUiTargets(repo.root, request).prepared;
			if (variant !== 'valid') expect(prepare).toThrow();
			else expect(prepare().map((r) => r.sharedDependencies)).toEqual([['Projects'], []]);
		});
	}
);
