import { test } from 'vitest';
import {
	bundledTrackerFiles,
	trackerBundleLayout,
	trackerLabel
} from '../../packages/desktop/src/services/development-tooling/tracker-bundle/trackerBundleLayout';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'desktop.service.development-tooling-tracker-bundle-tracker-bundle-layout';

test('Lays out every Tracker path under the home directory', () => {
	const home = '/Users/me';
	const layout = trackerBundleLayout(home);
	expect(layout).toEqual({
		releases: '/Users/me/.local/state/tracker/harness-releases',
		record: '/Users/me/.local/state/tracker/tracker-bundle.json',
		lock: '/Users/me/.local/state/tracker/native-install/mac.lock',
		launcher: '/Users/me/.local/libexec/harness/harness',
		entry: '/Users/me/.local/bin/tracker',
		agent: '/Users/me/Library/LaunchAgents/local.harness.tracker.plist',
		config: '/Users/me/.config/harness/tracker.json',
		logs: '/Users/me/.local/state/harness/tracker-native/logs'
	});
	expect(trackerLabel).toBe('local.harness.tracker');
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerBundleLayout',
			state: 'lays-out-every-path-under-home',
			evidence: 'examples-cases',
			file: 'lays-out-every-path-under-home.json'
		},
		[
			{
				name: 'derive every Tracker path from the home directory',
				input: { home },
				output: layout
			},
			{
				name: 'read the Tracker launch agent label',
				input: { export: 'trackerLabel' },
				output: trackerLabel
			}
		]
	);
});

test('Names the executable and shim inside the app bundle', () => {
	const app = '/Applications/Harness.app';
	const files = bundledTrackerFiles(app);
	expect(files).toEqual({
		executable: '/Applications/Harness.app/Contents/Helpers/harness',
		shim: '/Applications/Harness.app/Contents/Resources/tracker-shim.sh'
	});
	recordExampleCases(
		{
			unitId,
			symbol: 'bundledTrackerFiles',
			state: 'bundled-files-inside-app',
			evidence: 'examples-cases',
			file: 'bundled-files-inside-app.json'
		},
		[
			{
				name: 'locate the executable and shim in the app bundle',
				input: { app },
				output: files
			}
		]
	);
});
