import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import type { CheckReport } from '../src/cli/program/manageUnits.types';
import { runHarness } from './support/cli';
import { projectAt, unitProject, type UnitProject } from './support/unitProject';

const pieces = (
	'controller service decorator component test feature migration view layout api store hook ' +
	'e2e adapter repository validator serializer policy job notification seeder command util ' +
	'mailer helper concern channel resource form partial initializer config middleware'
).split(' ');

async function contractErrors(project: UnitProject): Promise<string[]> {
	await project.harness(['units', 'index', '--write']);
	const checked = await project.harness(['units', 'check', '--json'], false);
	return [...new Set((JSON.parse(checked.stdout) as CheckReport).errors)].sort();
}

test('every generator in a fresh app leaves a registry that passes units check', async () => {
	const project = await unitProject('app');
	try {
		for (const kind of pieces) await project.harness(['generate', kind, `Sample-${kind}`]);
		for (const adapter of ['d1', 'postgres', 'sqlite'])
			await project.harness(['generate', 'model', `Note-${adapter}`, '--adapter', adapter]);
		await project.harness(['units', 'index', '--write']);
		const unadopted = await project.harness(['units', 'check'], false);
		expect(unadopted.stderr).toContain('run harness units uid-backfill --write');
		await project.harness(['units', 'uid-backfill', '--write']);
		expect(await contractErrors(project)).toEqual([]);
	} finally {
		await rm(dirname(project.root), { recursive: true, force: true });
	}
}, 180_000);

test.each(['2d', '3d'])('a fresh %s game passes units check', async (dimension) => {
	const parent = await mkdtemp(join(tmpdir(), 'harness-units-game-'));
	try {
		await runHarness(['new', 'game', 'demo', '--dimension', dimension], parent);
		expect(await contractErrors(projectAt(join(parent, 'demo')))).toEqual([]);
	} finally {
		await rm(parent, { recursive: true, force: true });
	}
}, 120_000);
