import { afterEach, expect, test } from 'vitest';
import { mkdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { replaceSymlink } from '../src/services/development-tooling/tracker-bundle/replaceSymlink';
import { installBundledTracker } from '../src/services/development-tooling/tracker-bundle/installBundledTracker';
import { trackerBundleLayout } from '../src/services/development-tooling/tracker-bundle/trackerBundleLayout';
import { fakeLaunchd, sessionToolsFixture, trackerFixture } from './tracker-bundle-fixture';

const revision = 'a'.repeat(40);
const fixtures: string[] = [];
afterEach(() => {
	for (const root of fixtures.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture() {
	const made = trackerFixture();
	fixtures.push(made.root);
	const layout = trackerBundleLayout(made.home);
	return { ...made, layout, tools: sessionToolsFixture(made.home, layout.releases) };
}
const darwin = test.runIf(process.platform === 'darwin');

darwin('session tool links are repointed before the new service starts', async () => {
	const { app, home, layout, tools } = fixture();
	const launchd = fakeLaunchd();
	launchd.loaded = true;
	const atStart: string[][] = [];
	const run = launchd.host.run;
	launchd.host.run = async (file, args, env) => {
		if (args[0] === 'bootstrap') atStart.push(tools.targets());
		return run(file, args, env);
	};
	const outcome = await installBundledTracker({ app, revision, home, host: launchd.host });
	const release = join(layout.releases, (outcome as { release: string }).release);
	const expected = [join(release, 'harness'), join(release, 'tracker-shim.sh')];
	expect(outcome.status).toBe('installed');
	expect(atStart).toEqual([expected]);
	expect(tools.targets()).toEqual(expected);
});

darwin('an unchanged app repairs session tool links left on an older release', async () => {
	const { app, home, layout, tools } = fixture();
	const launchd = fakeLaunchd();
	const link = join(tools.directory, 'retry-link');
	mkdirSync(link);
	await expect(replaceSymlink(link, tools.previous[0])).rejects.toThrow();
	rmSync(link, { recursive: true });
	await replaceSymlink(link, tools.previous[0]);
	expect(readlinkSync(link)).toBe(tools.previous[0]);
	const first = await installBundledTracker({ app, revision, home, host: launchd.host });
	const release = join(layout.releases, (first as { release: string }).release);
	tools.point(tools.previous);
	const again = await installBundledTracker({ app, revision, home, host: launchd.host });
	expect(again.status).toBe('current');
	expect(tools.targets()).toEqual([join(release, 'harness'), join(release, 'tracker-shim.sh')]);
});

darwin('a rolled back install puts the session tool links back', async () => {
	const { app, home, tools } = fixture();
	const launchd = fakeLaunchd();
	launchd.loaded = true;
	launchd.ready = (executable) => executable === tools.previous[0];
	const outcome = await installBundledTracker({
		app,
		revision,
		home,
		host: launchd.host,
		readyAttempts: 2
	});
	expect(outcome.status).toBe('rolled-back');
	expect(tools.targets()).toEqual(tools.previous);
});

darwin('session tools this app did not link are left alone', async () => {
	const { app, home, root, tools } = fixture();
	const wrapper = join(tools.directory, 'tracker');
	rmSync(wrapper);
	writeFileSync(wrapper, 'hand-written wrapper');
	const elsewhere = join(root, 'checkout', 'harness');
	mkdirSync(join(elsewhere, '..'));
	rmSync(join(tools.directory, 'harness'));
	symlinkSync(elsewhere, join(tools.directory, 'harness'));
	const outcome = await installBundledTracker({ app, revision, home, host: fakeLaunchd().host });
	expect(outcome.status).toBe('installed');
	expect(readlinkSync(join(tools.directory, 'harness'))).toBe(elsewhere);
});
