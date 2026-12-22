import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	alive,
	footprints,
	processes
} from '../output/built-factories/TestFactory/steps/prepare-env/electron-guard/host';
import {
	isTestElectron,
	limits
} from '../output/built-factories/TestFactory/steps/prepare-env/electron-guard/policy';
import { sweepElectron } from '../output/built-factories/TestFactory/steps/prepare-env/electron-guard/sweep';
import { electronWatch } from '../output/built-factories/TestFactory/steps/prepare-env/electron-guard/watch';
import { useFakeElectron } from './support/fakeElectron';

const fx = useFakeElectron();

describe('safety net on real processes', () => {
	test('reads real footprints and picks out only the fake among real processes', async () => {
		const child = spawn(fx.fake, [join(fx.root, 'app.js'), 'wait']);
		fx.started.push(child);
		await expect.poll(() => existsSync(join(fx.root, 'pid'))).toBe(true);
		const list = processes();
		expect(footprints().get(child.pid!)).toBeGreaterThan(1);
		const stops = sweepElectron({
			processes: list.filter((p) => p.pid === child.pid || !isTestElectron(p.command)),
			footprints: new Map(),
			lease: null,
			alive,
			memory: { unmanagedSince: new Map([[child.pid!, -limits.orphanMs]]) },
			now: 0
		});
		expect(stops.map((stop) => stop.pid)).toEqual([child.pid]);
	});
	test('report-only names an orphaned fake and leaves it running', async () => {
		const child = spawn(fx.fake, [join(fx.root, 'app.js'), 'wait']);
		fx.started.push(child);
		await expect.poll(() => existsSync(join(fx.root, 'pid'))).toBe(true);
		const alerts: string[] = [];
		const tick = electronWatch({ report: true, everyMs: 0, alert: (line) => alerts.push(line) });
		await tick(0);
		const lines = await tick(limits.orphanMs);
		expect(lines.join('\n')).toContain(`would stop. Test Electron ${child.pid}`);
		expect(alerts).toEqual(expect.arrayContaining([expect.stringContaining(String(child.pid))]));
		expect(alive(child.pid!)).toBe(true);
	}, 40_000);
});
