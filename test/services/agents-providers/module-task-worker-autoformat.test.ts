import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatTaskWrites } from '../../../src/services/agents-providers/module-task-worker-service/formatTaskWrites';

describe('formatTaskWrites', () => {
	it('runs local prettier on in-scope formattable files and skips non-formattable ones', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'harness-autoformat-'));
		try {
			const binDir = join(dir, 'node_modules', '.bin');
			await mkdir(binDir, { recursive: true });
			const logFile = join(dir, 'prettier-args.txt');
			const stub = join(binDir, 'prettier');
			await writeFile(stub, `#!/bin/sh\nprintf '%s\\n' "$@" > "${logFile}"\n`);
			await chmod(stub, 0o755);
			await writeFile(join(dir, 'alpha.ts'), 'export const x=1;\n');
			await writeFile(join(dir, 'notes.bin'), 'raw\n');

			const formatted = await formatTaskWrites(
				dir,
				['alpha.ts', 'notes.bin', 'missing.ts'],
				new AbortController().signal
			);

			expect(formatted).toBe(true);
			const args = (await readFile(logFile, 'utf8')).trim().split('\n');
			expect(args).toEqual(['--write', '--ignore-unknown', 'alpha.ts']);
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});

	it('returns false immediately when prettier is not installed', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'harness-no-prettier-'));
		try {
			await writeFile(join(dir, 'alpha.ts'), 'export const x=1;\n');
			const formatted = await formatTaskWrites(dir, ['alpha.ts'], new AbortController().signal);
			expect(formatted).toBe(false);
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});
});
