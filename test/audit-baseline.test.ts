import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { auditBaselineGrowth } from '../scripts/audit-baseline-ratchet';
import { auditBaselineFile } from '../src/audit/development-tooling/auditBaseline';
import type { AuditBaselineFile } from '../src/audit/development-tooling/auditBaseline.types';
import { runAudit } from '../src/cli/program/runAudit';
import { withTempDir } from './support/temporary';

const branches = (name: string, count: number) =>
	[
		`export function ${name}(value: number): number {`,
		...Array.from({ length: count }, (_, index) => `\tif (value === ${index}) return ${index};`),
		'\treturn value;',
		'}',
		''
	].join('\n');
const lines = (count: number) =>
	Array.from({ length: count }, (_, index) => `export const value${index} = ${index};`).join('\n');

/** A project whose debt is one complex function and one long file, already recorded. */
async function withRecordedDebt(use: (root: string) => Promise<void>) {
	vi.stubEnv('HARNESS_ANALYTICS_DISABLED', '1');
	try {
		await withTempDir('audit-baseline-', async (root) => {
			await mkdir(join(root, 'src/core'), { recursive: true });
			await writeFile(join(root, 'src/core/route.ts'), branches('route', 12));
			await writeFile(join(root, 'src/core/table.ts'), lines(230));
			expect((await audit(root)).exitCode).toBe(1);
			expect((await audit(root, true)).printed).toContain('Recorded 2 known audit findings');
			await use(root);
		});
	} finally {
		vi.unstubAllEnvs();
	}
}

async function audit(root: string, updateBaseline = false) {
	const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
	const previous = process.exitCode;
	process.exitCode = undefined;
	try {
		await runAudit(root, { updateBaseline });
		return { printed: log.mock.calls.flat().join('\n'), exitCode: process.exitCode ?? 0 };
	} finally {
		log.mockRestore();
		process.exitCode = previous;
	}
}

const readBaseline = async (root: string) =>
	JSON.parse(await readFile(join(root, auditBaselineFile), 'utf8')) as AuditBaselineFile;

test('an existing finding passes, also after its lines have moved', async () => {
	await withRecordedDebt(async (root) => {
		await writeFile(join(root, 'src/core/route.ts'), `// moved\n\n${branches('route', 12)}`);
		const result = await audit(root);
		expect(result.exitCode).toBe(0);
		expect(result.printed).toContain('Known debt: 2 findings');
		expect(result.printed).not.toContain('still listed');
	});
});

test('a new finding fails, also in a file that already has recorded debt', async () => {
	await withRecordedDebt(async (root) => {
		await writeFile(
			join(root, 'src/core/route.ts'),
			branches('route', 12) + branches('secondRoute', 11)
		);
		const result = await audit(root);
		expect(result.exitCode).toBe(1);
		expect(result.printed.match(/\[max-complexity\]/g)).toHaveLength(1);
		expect(result.printed).toContain('has complexity 12');
	});
});

test('new debt does not hide behind a recorded finding that was fixed', async () => {
	await withRecordedDebt(async (root) => {
		await writeFile(join(root, 'src/core/route.ts'), branches('otherRoute', 12));
		const result = await audit(root);
		expect(result.exitCode).toBe(1);
		expect(result.printed).toContain('route (13) is fixed but still listed');
	});
});

test.each([
	[
		'src/core/route.ts',
		branches('route', 13),
		'complexity 14. Limit is 10. The recorded debt allows 13'
	],
	[
		'src/core/table.ts',
		lines(231),
		'231 lines. Limit is 220. Split it by responsibility. The recorded'
	]
])('a worsened finding fails: %s', async (path, contents, message) => {
	await withRecordedDebt(async (root) => {
		await writeFile(join(root, path), contents);
		const result = await audit(root);
		expect(result.exitCode).toBe(1);
		expect(result.printed).toContain(message);
		await expect(audit(root, true)).rejects.toThrow('can only shrink');
	});
});

test('a fixed or improved finding is named until the list is updated', async () => {
	await withRecordedDebt(async (root) => {
		await writeFile(join(root, 'src/core/route.ts'), branches('route', 11));
		await writeFile(join(root, 'src/core/table.ts'), lines(20));
		const before = await audit(root);
		expect(before.exitCode).toBe(0);
		expect(before.printed).toContain('route (13) is now 12 but still listed');
		expect(before.printed).toContain('file (230) is fixed but still listed');
		await audit(root, true);
		expect((await readBaseline(root)).entries).toEqual([
			{ path: 'src/core/route.ts', rule: 'max-complexity', subject: 'route', value: 12 }
		]);
		expect((await audit(root)).printed).not.toContain('still listed');
	});
});

test('an entry added by hand fails, and an update run does not add one either', async () => {
	await withRecordedDebt(async (root) => {
		await writeFile(join(root, 'src/core/extra.ts'), branches('extra', 12));
		await expect(audit(root, true)).rejects.toThrow(
			/can only shrink[\s\S]*src\/core\/extra\.ts \[max-complexity\] extra \(13\)/
		);
		const file = await readBaseline(root);
		file.entries.push({
			path: 'src/core/extra.ts',
			rule: 'max-complexity',
			subject: 'extra',
			value: 13
		});
		await writeFile(join(root, auditBaselineFile), JSON.stringify(file));
		await expect(audit(root)).rejects.toThrow('changed by hand');
		await expect(audit(root, true)).rejects.toThrow('changed by hand');
	});
});

test('the debt ratchet refuses a baseline that grew since the base commit', () => {
	const route = { path: 'src/core/route.ts', rule: 'max-complexity', subject: 'route', value: 13 };
	const extra = { ...route, subject: 'extra' };
	expect(auditBaselineGrowth([route, extra], [{ ...route, value: 12 }])).toEqual([]);
	expect(auditBaselineGrowth([route], [route, extra])).toEqual([
		'src/core/route.ts [max-complexity] extra (13)'
	]);
	expect(auditBaselineGrowth([route], [{ ...route, value: 14 }])).toEqual([
		'src/core/route.ts [max-complexity] route (14)'
	]);
});
