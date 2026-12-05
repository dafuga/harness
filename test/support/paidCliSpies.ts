import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';

/** Provider CLIs that would be paid: each one only records that it was started. */
export async function paidCliSpies(root: string) {
	const bin = join(root, 'paid-bin');
	const calls = join(root, 'paid-calls.log');
	await mkdir(bin, { recursive: true });
	for (const cli of ['claude', 'codex', 'gemini', 'agy']) {
		await writeFile(join(bin, cli), `#!/bin/sh\necho "${cli} $*" >> "${calls}"\nexit 1\n`);
		await chmod(join(bin, cli), 0o755);
	}
	const paid = () => readFile(calls, 'utf8').catch(() => '');
	return { path: bin + delimiter + process.env.PATH, paid };
}
