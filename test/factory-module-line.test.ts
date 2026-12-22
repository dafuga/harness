import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { moduleLineFindings } from '../src/commands/development-tooling/factory-command/FactoryReferenceCheckFactory.moduleLines';
import { runFactoryReferenceCheck } from '../src/commands/development-tooling/factory-command/factoryReferenceCli';

const from = (name: string) => `from '@dafuga01/factory-runtime/modules/${name}';\n`;
const head = `import { checkAccess } ${from('checkAccess')}import { sendCommand } ${from('sendCommand')}
const access = checkAccess({});
const command = sendCommand({});
`;

async function check(body: string) {
	const root = mkdtempSync(join(tmpdir(), 'module-line-'));
	const folder = join(root, 'packages/hub/src/lib/factories');
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(folder, 'NotesServerFactory.ts'), head + body);
	try {
		return await runFactoryReferenceCheck({ root });
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

describe('shared module order in check-factories', () => {
	it('passes the factories in this repository', () => {
		expect(moduleLineFindings(process.cwd())).toEqual([]);
	});
	it('passes a guard that comes before the outside action', async () => {
		expect((await check('export const run = () => access(1) && command(send);')).valid).toBe(true);
	});
	it.each([
		['no guard call', 'export const run = () => command(send);'],
		['the action first', 'export const run = () => [command(send), access(1)];'],
		['a guard only in a comment', '// access(1)\nexport const run = () => command(send);'],
		['an action used elsewhere', 'export const run = () => access(1);\nexport { command };']
	])('fails a factory with %s', async (_name, body) => {
		const result = await check(body);
		expect(result.valid).toBe(false);
		expect(result.errors).toMatchObject([
			{ code: 'unsafe-module-line', factory: 'NotesServerFactory' }
		]);
	});
});
