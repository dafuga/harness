import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { main } from '../scripts/report-feature-status/featureStatusReport';
import {
	featureStatusReport,
	linkedUnits,
	verifiedUnitsInHistory
} from '../scripts/report-feature-status';
import { withTempDir, withTempRepo } from './support/temporary';

const metadata = (status: string, unitIds: string[] = []) =>
	`---\nstatus: ${status}\nshippedIn: null\nunitIds: ${JSON.stringify(unitIds)}\nowner: null\nreviewedAt: null\n---\n\n# Feature\n`;

test('reports stale planned docs from complete matching loops and verified linked units', async () => {
	await withTempDir('harness-feature-status-', async (root) => {
		const planned = join(root, 'specification/features/planned/agent-creation.md');
		const implemented = join(
			root,
			'packages/desktop/specification/features/implemented/finished.md'
		);
		const loop = join(root, 'specification/loops/agent-creation');
		await mkdir(join(root, 'specification/features/planned'), { recursive: true });
		await mkdir(join(root, 'packages/desktop/specification/features/implemented'), {
			recursive: true
		});
		await mkdir(loop, { recursive: true });
		await writeFile(planned, metadata('planned', ['desktop.component.agent-creation']));
		await writeFile(implemented, metadata('implemented'));
		await writeFile(
			join(loop, 'loop.json'),
			JSON.stringify({ steps: [{ status: 'complete' }, { status: 'complete' }] })
		);
		const report = featureStatusReport(root, new Set(['desktop.component.agent-creation']));
		expect(report).toMatchObject({ documents: 2, planned: 1, implemented: 1 });
		expect(report.stalePlanned).toEqual([
			{
				path: 'specification/features/planned/agent-creation.md',
				reasons: [
					'complete loop specification/loops/agent-creation',
					'verified units desktop.component.agent-creation'
				]
			}
		]);
		expect(report.missingOwnershipOrDateEvidence).toHaveLength(2);
		// Folder/frontmatter disagreement is deterministic drift; unknown owner dates remain reports.
		await writeFile(implemented, metadata('planned'));
		const oldArgs = process.argv;
		const oldExit = process.exitCode;
		const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
		const output = vi.spyOn(console, 'log').mockImplementation(() => {});
		try {
			process.argv = ['bun', 'feature-status', '--check'];
			main();
			expect(process.exitCode).toBe(1);
			expect(featureStatusReport(root, new Set()).classificationMismatches).toHaveLength(1);
		} finally {
			process.argv = oldArgs;
			process.exitCode = oldExit;
			cwd.mockRestore();
			output.mockRestore();
		}
	});
});

test('reads only explicit feature links from unit manifests', async () => {
	await withTempDir('harness-feature-units-', async (root) => {
		const units = join(root, 'specification/units');
		await mkdir(units, { recursive: true });
		await writeFile(
			join(units, 'linked.json'),
			JSON.stringify({
				id: 'reports.function.preview-owner',
				documentation: 'packages/reports/specification/features/planned/managed-preview-server.md'
			})
		);
		await writeFile(join(units, 'unlinked.json'), JSON.stringify({ id: 'reports.function.other' }));
		expect(
			linkedUnits(root).get(
				'packages/reports/specification/features/planned/managed-preview-server.md'
			)
		).toEqual(['reports.function.preview-owner']);
	});
});

test('recognizes a passed evidence-branch record as a warning signal for its unit', async () => {
	await withTempRepo(async ({ root, git }) => {
		git('checkout', '-q', '-b', 'harness-evidence');
		const record = join(root, 'records/commit/record/record.json');
		await mkdir(join(root, 'records/commit/record'), { recursive: true });
		await writeFile(
			record,
			JSON.stringify({
				status: 'passed',
				components: [{ unit: 'unit.feature' }, { unit: 'unit+second' }]
			})
		);
		git('add', 'records');
		git('commit', '-q', '-m', 'fixture');
		expect(
			verifiedUnitsInHistory(root, new Set(['unit.feature', 'unit+second', 'unitXfeature']))
		).toEqual(new Set(['unit.feature', 'unit+second']));
		expect(verifiedUnitsInHistory(root, new Set(['unit.unknown']))).toEqual(new Set());
	});
});

test('one completed trace can link multiple planned documents and each report sees fresh evidence', async () => {
	await withTempDir('feature-status-trace-', async (root) => {
		const paths = ['one', 'two'].map((name) => 'specification/features/planned/' + name + '.md');
		const loop = join(root, 'specification/loops/shared');
		await mkdir(loop, { recursive: true });
		await mkdir(join(root, 'specification/features/planned'), { recursive: true });
		for (const path of paths) await writeFile(join(root, path), metadata('planned'));
		await writeFile(join(loop, 'trace.ndjson'), paths.join('\n'));
		const file = join(loop, 'loop.json');
		await writeFile(file, JSON.stringify({ steps: [{ status: 'complete' }] }));
		expect(featureStatusReport(root, new Set()).stalePlanned).toEqual(
			paths.map((path) => ({ path, reasons: ['complete loop specification/loops/shared'] }))
		);
		await writeFile(file, JSON.stringify({ steps: [{ status: 'pending' }] }));
		expect(featureStatusReport(root, new Set()).stalePlanned).toEqual([]);
	});
});
