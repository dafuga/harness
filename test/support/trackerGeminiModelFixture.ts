import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { trackerHostModelPolicy } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostModelPick';
import { configuredLaunchRuntime } from './trackerLaunchConfigFixture';

/** A native host with Antigravity, Codex and Claude bound, and one open item. */
export function geminiModelFixture(root: string) {
	const { database, runtime } = configuredLaunchRuntime(root);
	const config = {
		managed: {
			tmux: `${root}/tmux`,
			stateDirectory: root,
			trackerBinDirectory: root,
			native: {
				agy: `${root}/agy`,
				codex: `${root}/codex`,
				claude: `${root}/claude`,
				profile: root
			}
		},
		repositories: {}
	};
	const item = { id: 'gemini0002', title: 'Update README', kind: 'task', status: 'open' } as const;
	runtime.store.appendLocal({
		itemId: item.id,
		fields: { title: item.title, status: 'open', kind: 'task' }
	});
	return { database, runtime, config, item };
}

/**
 * The host's model policy under a model-status.md heading, with quota readings published the
 * way the Mac app publishes them. HOME must already point at root.
 */
export function antigravityModelPolicy(root: string, heading: string, at: number) {
	const fixture = geminiModelFixture(root);
	const file = join(root, 'model-status.md');
	writeFileSync(file, `${heading}\n`);
	const models = trackerHostModelPolicy(fixture.runtime.store, fixture.config, {
		now: () => at,
		platform: 'darwin',
		ladderConfig: { autolaunch: { modelStatusFile: file } }
	});
	const directory = join(root, '.cache', 'harness', 'tracker-quota');
	mkdirSync(directory, { recursive: true, mode: 0o700 });
	const publish = (name: string, left: number) =>
		writeFileSync(join(directory, name + '.json'), JSON.stringify([at, left]), { mode: 0o600 });
	return { ...fixture, models, publish };
}
