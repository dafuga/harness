import { rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { format } from 'prettier';
import { expect, test } from 'vitest';
import type { CheckReport } from '../src/cli/program/manageUnits.types';
import { modelFiles } from '../src/templates/development-tooling/model';
import { pieceFiles } from '../src/templates/development-tooling/pieces';
import { separateTypeDeclarations } from '../src/templates/development-tooling/separateTypeDeclarations';
import { runHarness } from './support/cli';
import { withTempDir } from './support/temporary';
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

const declaredType = (source: string, name: string) =>
	new RegExp(`export (interface|type) ${name}\\b`).test(source);

test('every type a generator imports from a types file is exported by it', () => {
	const missing = pieces.flatMap((kind) => {
		const files = separateTypeDeclarations(pieceFiles(kind as 'hook', 'UserProfile', {}));
		const types = files.filter((file) => file.path.endsWith('.types.ts'));
		return types.flatMap((declarations) => {
			const stem = declarations.path.split('/').at(-1)!.replace(/\.ts$/, '');
			const imported = new RegExp(`import type \\{([^}]+)\\} from '\\./${stem}'`, 'g');
			return files.flatMap((file) =>
				[...file.contents.matchAll(imported)]
					.flatMap((match) => match[1].split(',').map((name) => name.trim()))
					.filter((name) => name && !declaredType(declarations.contents, name))
					.map((name) => `${kind}: ${name}`)
			);
		});
	});
	expect(missing).toEqual([]);
});

test.each(['validator', 'serializer', 'form', 'hook'] as const)(
	'a %s starter with an everyday two-word name is already formatted',
	async (kind) => {
		const style = { useTabs: true, singleQuote: true, trailingComma: 'none', printWidth: 100 };
		for (const file of pieceFiles(kind, 'UserProfile', {}))
			expect(file.contents, file.path).toBe(
				await format(file.contents, { ...style, trailingComma: 'none', filepath: file.path })
			);
	}
);

test.each(['Post', 'OrderShipment', 'CustomerSubscription'])(
	'the %s model types are already formatted',
	async (name) => {
		const style = { useTabs: true, singleQuote: true, trailingComma: 'none', printWidth: 100 };
		for (const file of modelFiles({ name, fields: [], adapter: 'sqlite' }))
			if (file.path.endsWith(`${name}.types.ts`))
				expect(file.contents).toBe(
					await format(file.contents, { ...style, trailingComma: 'none', filepath: file.path })
				);
	}
);

test.each(['2d', '3d'])(
	'a fresh %s game passes units check',
	(dimension) =>
		withTempDir('harness-units-game-', async (parent) => {
			await runHarness(['new', 'game', 'demo', '--dimension', dimension], parent);
			expect(await contractErrors(projectAt(join(parent, 'demo')))).toEqual([]);
		}),
	120_000
);
