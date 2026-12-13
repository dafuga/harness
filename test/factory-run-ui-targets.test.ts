/// <reference types="vite/client" />
import { createHash } from 'node:crypto';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { EXTENDED_HANDLERS } from '../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';

// Exercise the original registry handler before extraction and the independent host
// implementation while registration lands in the coordinated CLI change.
const [candidate] = Object.values(
	import.meta.glob<(typeof EXTENDED_HANDLERS)[string]>(
		'../src/commands/development-tooling/factory-command/factoryRunUiTargets.ts',
		{ eager: true, import: 'prepareUiTargets' }
	)
);
const prepare = candidate ?? EXTENDED_HANDLERS['target:prepare'];
const item = 'ui42';
const name = 'Inbox';
const dir = 'output/build-plans/Inbox/run-1';
const planPath = dir + '/plan.json';
const page = 'packages/hub/src/components/Inbox.svelte';
const badge = 'packages/reports/src/components/shared/Badge.svelte';
const section = {
	id: 'heading',
	title: 'Title',
	content: 'Show the inbox title',
	path: page,
	componentName: 'Inbox',
	sharedDependencies: ['Badge']
};
const shared = { name: 'Badge', kind: 'component', content: 'Show an unread count' };
const approved = {
	schemaVersion: 1,
	name,
	dir,
	run: 'run-1',
	parts: ['heading', 'Badge'],
	sections: [section],
	shared: [shared]
};
const invalid = { code: 'INVALID_BUILD_REQUEST' };

function write(root: string, path: string, content: string) {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
}

function fixture(repo: TemporaryRepo, overrides: Record<string, unknown> = {}) {
	const approvedPlan = { ...approved, ...overrides };
	const bytes = JSON.stringify(approvedPlan, null, 2) + '\n';
	write(repo.root, planPath, bytes);
	write(repo.root, badge, '<span>Count</span>');
	repo.git('add', '.');
	repo.git('commit', '-qm', 'plan');
	const planCommit = repo.git('rev-parse', 'HEAD');
	const planSha256 = createHash('sha256').update(bytes).digest('hex');
	const parts = ['heading', { name: 'Badge' }];
	const plan = {
		name,
		item,
		branch: 'build/' + item,
		target: 'page',
		from: planCommit,
		parts,
		remainingParts: parts,
		plannedParts: parts,
		plannedPartNames: approved.parts
	};
	return {
		item,
		buildName: name,
		planPath,
		planCommit,
		planSha256,
		approvedPlan,
		plan,
		targets: ['page']
	};
}

test('prepares new page targets and marks existing shared catalog components as read-only reused in page builds', async () => {
	await withTempRepo(async (repo) => {
		const req = fixture(repo);
		write(repo.root, planPath, 'uncommitted edit');
		const common = { planSha256: req.planSha256 };
		const expected = [
			{
				...common,
				part: 'heading',
				target: page,
				path: page,
				componentName: 'Inbox',
				content: section.content,
				sharedDependencies: ['Badge']
			}
		];
		const start = performance.now();
		const result = await prepare(repo.root, req);
		expect(result.prepared, 'expected only non-reused targets in prepared').toEqual(expected);
		expect(result.ok).toBe(true);
		expect(result.judgeRows).toEqual(expected.map((row) => ({ ...row, status: 'pending-review' })));
		expect(result.reused).toEqual([
			{
				part: 'Badge',
				path: badge,
				componentName: 'Badge',
				commit: req.planCommit,
				blob: expect.stringMatching(/^[a-f0-9]{40}$/)
			}
		]);
		expect(performance.now() - start).toBeLessThan(5000);
		expect(repo.git('status', '--porcelain')).toBe('M ' + planPath);

		// A standalone component build still prepares an existing component as a writable code target
		const compPlan = { ...req.plan, target: 'component', parts: [{ name: 'Badge' }], remainingParts: [{ name: 'Badge' }] };
		const compResult = await prepare(repo.root, { ...req, targets: ['component'], plan: compPlan });
		expect((compResult.prepared as Array<{ part: string }>).map((r) => r.part)).toEqual(['Badge']);
		expect(compResult.reused).toBeUndefined();

		// Unchanged check passes while the reused file matches planCommit, and fails if edited on disk
		const { verifyReusedUnchanged } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunUiTargets'
		);
		const reused = result.reused as Parameters<typeof verifyReusedUnchanged>[1];
		expect(verifyReusedUnchanged(repo.root, reused)).toEqual([]);
		write(repo.root, badge, '<span>Mutated</span>');
		expect(verifyReusedUnchanged(repo.root, reused)[0]).toContain('modified on disk');
	});
});

test('keeps remaining object parts in order even when two sections share a file', async () => {
	await withTempRepo(async (repo) => {
		const req = fixture(repo, {
			parts: ['heading', 'details', 'Badge'],
			sections: [section, { ...section, id: 'details', content: 'List unread messages' }]
		});
		const parts = [{ id: 'details' }, { part: 'heading' }];
		const plan = {
			...req.plan,
			parts,
			remainingParts: parts,
			plannedParts: req.approvedPlan.parts,
			plannedPartNames: req.approvedPlan.parts,
			landedParts: ['Badge']
		};
		const result = await prepare(repo.root, { ...req, plan });
		expect(result.judgeRows).toMatchObject([
			{ part: 'details', target: page, content: 'List unread messages' },
			{ part: 'heading', target: page, sharedDependencies: ['Badge'] }
		]);
	});
});

test('rejects substitutions of provenance, identity, scope or an unsettled part', async () => {
	await withTempRepo(async (repo) => {
		const req = fixture(repo);
		const plan = req.plan;
		for (const change of [
			{ targets: [] },
			{ targets: ['production-web'] },
			{ targets: ['page', 'other'] },
			{ planSha256: '0'.repeat(64) },
			{ planCommit: 'HEAD' },
			{ planPath: '../plan.json' },
			{ approvedPlan: { ...approved, shared: [] } },
			{ item: 'other' },
			{ buildName: 'other' },
			{ plan: { ...plan, from: 'main' } },
			{ plan: { ...plan, branch: 'build/other' } },
			{ plan: { ...plan, remainingParts: [] } },
			{ plan: { ...plan, remainingParts: ['heading', 'heading'] } },
			{ plan: { ...plan, parts: ['unknown'], remainingParts: ['unknown'] } },
			{
				plan: {
					...plan,
					parts: [{ name: 'heading', path: 'src/Other.svelte' }],
					remainingParts: [{ name: 'heading', path: 'src/Other.svelte' }]
				}
			}
		])
			expect(() => prepare(repo.root, { ...req, ...change }), JSON.stringify(change)).toThrowError(
				expect.objectContaining(invalid)
			);
	});
});

test.each([
	{ path: '../Inbox.svelte' },
	{ path: '/src/Inbox.svelte' },
	{ path: 'output/Inbox.svelte' },
	{ path: 'src/../Inbox.svelte' },
	{ path: 'src/Inbox.ts' },
	{ path: 'src/.hidden/Inbox.svelte' },
	{ path: 'src/Other.svelte' },
	{ path: undefined },
	{ content: ' ' },
	{ sharedDependencies: ['Unknown'] },
	{ sharedDependencies: ['Badge', 'Badge'] }
])('refuses unsafe or unresolved committed section %#', async (change) => {
	await withTempRepo((repo) => {
		const req = fixture(repo, { sections: [{ ...section, ...change }] });
		expect(() => prepare(repo.root, req)).toThrowError(expect.objectContaining(invalid));
	});
});

test('rejects ambiguous existing components and never follows symlinks', async () => {
	await withTempRepo((repo) => {
		write(repo.root, 'src/Badge.svelte', 'duplicate');
		const req = fixture(repo);
		expect(() => prepare(repo.root, req)).toThrowError(expect.objectContaining(invalid));
	});
	await withTempRepo((repo) => {
		const req = fixture(repo);
		mkdirSync(join(repo.root, 'packages/hub/src'), { recursive: true });
		symlinkSync(repo.root, join(repo.root, 'packages/hub/src/components'));
		expect(() => prepare(repo.root, req)).toThrowError(expect.objectContaining(invalid));
	});
});
test('host outside adapter wires target:prepare to the verified preparation', async () =>
	withTempRepo(async (repo) => {
		const req = fixture(repo);
		const handler = EXTENDED_HANDLERS['target:prepare'];
		expect(handler, 'target:prepare must be registered').toBeTypeOf('function');
		expect(handler!(repo.root, req)).toEqual(await prepare(repo.root, req));
		const host = hostOutsideAdapter(repo.root, join(repo.root, 'out'));
		expect(await host('target', 'prepare', req)).toMatchObject({ ok: true });
	}));

test('refuses a committed source link even after the working copy changes', async () => {
	await withTempRepo((repo) => {
		mkdirSync(dirname(join(repo.root, page)), { recursive: true });
		symlinkSync(join(repo.root, badge), join(repo.root, page));
		const req = fixture(repo);
		repo.git('rm', '-q', page);
		expect(() => prepare(repo.root, req)).toThrowError(expect.objectContaining(invalid));
	});
});

test('prepare-targets-and-judge step accepts reused catalog components covering settled parts and names missing parts on error', async () => {
	const { executePrepareTargetsAndJudge } = await import(
		'../output/built-factories/UIBuildFactory/steps/prepare-targets-and-judge/prepare-targets-and-judge'
	);
	const settledPlan = {
		parts: ['HubProjectDetailPage', 'CardFrame', 'SectionHeading'],
		target: 'page'
	};
	const pageRow = {
		part: 'HubProjectDetailPage',
		target: 'packages/reports/src/built/pages/HubProjectDetailPage.svelte'
	};
	const reusedRows = [
		{ part: 'CardFrame', path: 'packages/reports/src/built/components/shared-primitives/CardFrame.svelte', commit: 'a'.repeat(40) },
		{ part: 'SectionHeading', path: 'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte', commit: 'a'.repeat(40) }
	];
	const ok = await executePrepareTargetsAndJudge(
		{ 'settled-plan': settledPlan, target: 'page' },
		{
			target: async () => ({
				ok: true,
				prepared: [pageRow],
				judgeRows: [{ ...pageRow, status: 'pending-review' }],
				reused: reusedRows
			})
		}
	);
	expect(ok['prepared-targets']).toEqual([pageRow]);
	expect(ok['judge-rows']).toEqual([{ ...pageRow, status: 'pending-review' }]);

	await expect(
		executePrepareTargetsAndJudge(
			{ 'settled-plan': settledPlan, target: 'page' },
			{
				target: async () => ({
					ok: true,
					prepared: [pageRow],
					judgeRows: [{ ...pageRow, status: 'pending-review' }],
					reused: [reusedRows[1]]
				})
			}
		)
	).rejects.toThrow(/Incomplete target evidence.*missing=CardFrame/);
});

test('page build refuses to start when a planned shared component is neither in the catalog nor in its targets', async () => {
	await withTempRepo((repo) => {
		const missingShared = {
			name: 'PageHeading',
			kind: 'component',
			path: 'packages/reports/src/built/components/PageHeading.svelte',
			content: 'Page heading'
		};
		const req = fixture(repo, {
			parts: ['heading', 'PageHeading'],
			sections: [{ ...section, sharedDependencies: ['PageHeading'] }],
			shared: [missingShared]
		});
		// Settled plan asks to build only 'heading' while PageHeading is NOT committed in planCommit
		const pageOnlyPlan = {
			...req.plan,
			parts: ['heading'],
			remainingParts: ['heading'],
			plannedParts: ['heading', { name: 'PageHeading' }],
			plannedPartNames: ['heading', 'PageHeading']
		};
		expect(() => prepare(repo.root, { ...req, plan: pageOnlyPlan })).toThrow(
			/Missing shared component "PageHeading"/
		);
	});
});
