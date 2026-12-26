import { expect, test } from 'vitest';
import { auditTypePlacement } from '../src/audit/development-tooling/architectureRules';
import type { AuditFile } from '../src/audit/development-tooling/adapters/types';
import { hostAccess } from '../src/commands/development-tooling/factory-command/factoryBuildCode';

const source =
	'type Row = { id: string };\nexport function executeLoad(row: Row) { return row.id; }\n';

function file(relativePath: string): AuditFile {
	return {
		absolutePath: `/repo/${relativePath}`,
		relativePath,
		extension: '.ts',
		contents: source,
		lines: source.split('\n'),
		structuralLines: source.split('\n'),
		limits: {} as AuditFile['limits'],
		size: source.length
	};
}

const rules = (path: string) => auditTypePlacement(file(path)).map((finding) => finding.rule);

test('a built factory step keeps its types in its one importless file', () => {
	expect(hostAccess("import type { Row } from './load.types';\n" + source)).toMatch(/host-access/);
	expect(rules('output/built-factories/TestFactory/steps/load-target/load-target.ts')).toEqual([]);
});

test('other files beside or under a step still separate their types', () => {
	for (const path of [
		'output/built-factories/TestFactory/steps/prepare-env/electron-guard/host.ts',
		'output/built-factories/TestFactory/steps/load-target/helper.ts',
		'output/built-factories/TestFactory/load-target.ts',
		'src/output/built-factories/TestFactory/steps/load-target/load-target.ts',
		'src/services/load-target/load-target.ts'
	])
		expect(rules(path), path).toEqual(['separate-type-declarations']);
});
