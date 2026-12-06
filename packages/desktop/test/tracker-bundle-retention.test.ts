import { afterEach, expect, test } from 'vitest';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { installBundledTracker } from '../src/services/development-tooling/tracker-bundle/installBundledTracker';
import { trackerBundleLayout } from '../src/services/development-tooling/tracker-bundle/trackerBundleLayout';
import { fakeLaunchd, trackerFixture, writeTrackerConfig } from './tracker-bundle-fixture';

const revision = 'a'.repeat(40);
const fixtures: string[] = [];
afterEach(() => {
	for (const root of fixtures.splice(0)) rmSync(root, { recursive: true, force: true });
});

test.runIf(process.platform === 'darwin')(
	'a new build keeps the previous release for rollback and prunes only its own old ones',
	async () => {
		const first = trackerFixture('#!/bin/sh\necho 0.1.0 one\n');
		fixtures.push(first.root);
		const appPath = join(first.app, 'Contents/Resources/app');
		mkdirSync(appPath);
		writeFileSync(join(appPath, 'package.json'), JSON.stringify({ revision }));
		const layout = trackerBundleLayout(first.home);
		writeTrackerConfig(first.home, 'hub');
		const launchd = fakeLaunchd();
		const ids: string[] = [];
		for (const build of ['two', 'three', 'four', 'five']) {
			writeFileSync(
				join(first.app, 'Contents/Helpers/harness'),
				`#!/bin/sh\necho 0.1.0 ${build}\n`
			);
			const outcome = await installBundledTracker({
				app: first.app,
				revision,
				home: first.home,
				host: launchd.host
			});
			ids.push((outcome as { release: string }).release);
		}
		const kept = ids.filter((id) => existsSync(join(layout.releases, id)));
		expect(kept).toEqual(ids.slice(-3));
		const record = JSON.parse(readFileSync(layout.record, 'utf8'));
		expect(record.current).toBe(ids[3]);
	}
);
