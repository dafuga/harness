import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

const source = (file: string) => readFileSync(file, 'utf8');

test('no package check or tracker bootstrap can dispatch legacy work', () => {
	const scripts = JSON.parse(source('package.json')).scripts;
	for (const [name, command] of Object.entries(scripts)) {
		if (name.startsWith('check:')) expect(command).toBe('bun scripts/shared-checks.ts');
	}
	expect(source('src/commands/projects-sessions/TrackerServeCommand.ts')).not.toContain(
		'startUnitPool'
	);
	for (const workflow of ['verify', 'evidence']) {
		expect(source('.github/workflows/harness-' + workflow + '.yml')).not.toMatch(
			/bun run check|verify run|shared-checks/
		);
	}
});

test.each(['--release', '--exact', '--drain', '--serve', '--part'])(
	'retired %s cannot open the queue',
	(flag) => {
		const entry = 'scripts/shared-checks.ts';
		expect(source(entry)).not.toContain('CheckQueue');
		const child = spawnSync('bun', [entry, flag], { encoding: 'utf8', timeout: 3000 });
		expect(child.status).toBe(1);
		expect(child.stderr.trim()).toBe('retired: use harness test units');
	}
);
