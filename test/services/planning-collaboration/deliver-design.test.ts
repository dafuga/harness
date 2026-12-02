import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { deliverDesign } from '../../../src/services/planning-collaboration/design-canvas-service/deliverDesign';
import type { DeliverCommandRunner } from '../../../src/services/planning-collaboration/design-canvas-service/deliverDesign.types';

const tempDirs: string[] = [];

afterEach(() => {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe('deliverDesign', () => {
	test('runs render, git commit/push, PR, attach, land, and flag in one pipeline', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'deliver-design-'));
		tempDirs.push(dir);
		writeFileSync(
			join(dir, 'flag.json'),
			JSON.stringify({
				question: 'Approve the weather card design?',
				options: ['Approve=Build it', 'Revise=Adjust layout'],
				recommend: 1,
				summary: 'Weather card artboards ready.'
			})
		);
		let rendered = false;
		const calls: string[] = [];
		const runner: DeliverCommandRunner = (cmd, args) => {
			calls.push(`${cmd} ${args.join(' ')}`);
			if (cmd === 'git' && args[0] === 'diff') return { status: 1, stdout: '', stderr: '' };
			if (cmd === 'gh' && args[1] === 'view') return { status: 1, stdout: '', stderr: '' };
			if (cmd === 'gh' && args[1] === 'create')
				return { status: 0, stdout: 'https://github.com/dafuga/harness/pull/999', stderr: '' };
			return { status: 0, stdout: '', stderr: '' };
		};

		const result = await deliverDesign(
			{
				root: dir,
				canvas: 'weather-card',
				item: 'zy1xdw',
				stage: 'design',
				flagFile: 'flag.json'
			},
			{
				run: runner,
				renderCanvas: async () => {
					rendered = true;
					return ['output/designs/weather-card/Card.png'];
				},
				attach: () => ({ url: 'https://hub.example/projects/harness/designs/weather-card' })
			}
		);

		expect(rendered).toBe(true);
		expect(result.prUrl).toBe('https://github.com/dafuga/harness/pull/999');
		expect(calls).toContain('git add designs/weather-card');
		expect(calls).toContain('git commit -m design: deliver weather-card');
		expect(calls).toContain('git push -u origin HEAD');
		expect(calls).toContain('tracker land zy1xdw https://github.com/dafuga/harness/pull/999');
		expect(
			calls.some(
				(c) =>
					c.startsWith('tracker flag zy1xdw Approve the weather card design?') &&
					c.includes('--design https://hub.example/projects/harness/designs/weather-card')
			)
		).toBe(true);
	});

	test('supports dry-run without executing mutations', async () => {
		const result = await deliverDesign({
			root: '/tmp',
			canvas: 'weather-card',
			item: 'zy1xdw',
			stage: 'design',
			dryRun: true
		});
		expect(result.dryRun).toBe(true);
		expect(result.commands).toContain('git add designs/weather-card');
		expect(result.commands).toContain('tracker land zy1xdw <PR>');
	});
});
