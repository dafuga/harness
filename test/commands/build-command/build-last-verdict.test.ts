import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { forgetVerdict } from '../../../src/commands/development-tooling/build-command/buildJudge';
import type {
	BuildJudge,
	BuildPart
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { createTempDirectory } from '../../support/temporary';

const part = { component: 'SegmentedControl', image: 'shared-3.png' } as BuildPart;
const built = '/builds/part-tester/HubWorkDialog/run-1/shared-3.built-191x29.png';
const click = {
	...{ row: 'e201', check: 'interact', viewport: '1440x960' },
	expected: 'button "By project" changes its state when it is clicked',
	seen: 'its state stays "false" and its picture is the same after a click'
};
const failed = {
	...{ part: 'SegmentedControl', kind: 'component', target: 'SegmentedControl.svelte' },
	...{ verdict: 'fail', rows: 2, failures: [click], notes: [], screenshots: [] },
	picture: { crop: 'output/build-plans/HubWorkDialog/run-1/shared-3.png', built }
};

test('a failed verdict is kept for the next round when its report is dropped; a passed one is not', async () => {
	const out = await createTempDirectory('last-verdict-');
	try {
		const judge: BuildJudge = { rows: 'part-rows.json', hash: 'ab12'.repeat(16), out };
		const [report, last] = [join(out, 'shared-3.json'), join(out, 'shared-3.last.md')];
		await writeFile(report, JSON.stringify(failed));
		await forgetVerdict(judge, part);
		expect(existsSync(report)).toBe(false);
		expect(existsSync(last)).toBe(true);
		const kept = await readFile(last, 'utf8');
		expect(kept).toContain(
			`- e201 [interact 1440x960] expected: ${click.expected}; seen: ${click.seen}`
		);
		expect(kept).toContain(built);
		// A round that died before its check leaves no report: the last verdict still stands.
		await forgetVerdict(judge, part);
		expect(existsSync(last)).toBe(true);
		await writeFile(report, JSON.stringify({ ...failed, verdict: 'pass', failures: [] }));
		await forgetVerdict(judge, part);
		expect(existsSync(last)).toBe(false);
	} finally {
		await rm(out, { recursive: true, force: true });
	}
});
