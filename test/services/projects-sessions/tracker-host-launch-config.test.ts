import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { trackerHostLaunch } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch';
import { trackerHostAdmission } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostAdmission';
import { trackerHostModelPolicy } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostModelPick';
import {
	configuredLaunchRuntime,
	fixtureNow,
	launchFixtureItem,
	seedFailedRuns
} from '../../support/trackerLaunchConfigFixture';
import { withTempDir } from '../../support/temporary';

const minute = 60_000;

test('a real launch learns from run history, as the pick preview does', () =>
	withTempDir('hnt-learn-', async (root) => {
		const fixture = configuredLaunchRuntime(root);
		try {
			seedFailedRuns(fixture.database, 'sonnet');
			expect(await launchFixtureItem(fixture, 'next200001')).toMatchObject({
				rung: 'opus',
				reason: expect.stringContaining('sonnet succeeded 0% on similar tasks')
			});
		} finally {
			fixture.database.close();
		}
	}));

test('configured learning, ladder, Claude window and default ETA reach the launch', () =>
	withTempDir('hnt-route-', async (root) => {
		const fixture = configuredLaunchRuntime(root, {
			launch: { defaultEtaMinutes: 30 },
			routing: {
				learning: { minSamples: 4 },
				claudeOnlyUntil: '2026-01-01T00:00:00Z',
				ladder: [{ id: 'sol', model: 'gpt-6.2-sol', effort: 'xhigh' }]
			}
		});
		try {
			seedFailedRuns(fixture.database, 'sol');
			expect(await launchFixtureItem(fixture, 'next200002')).toMatchObject({
				rung: 'sol',
				model: 'gpt-6.2-sol',
				reason: expect.not.stringContaining('succeeded'),
				eta_at: fixtureNow + 30 * minute
			});
			expect(fixture.options.ladderConfig).toMatchObject({
				autolaunch: { claudeOnlyUntil: '2026-01-01T00:00:00Z' }
			});
		} finally {
			fixture.database.close();
		}
	}));

test('configured run limits reach the dispatch policy', () =>
	withTempDir('hnt-limit-', async (root) => {
		const { database, runtime } = configuredLaunchRuntime(root);
		const limits = {
			maxRetries: 3,
			defaultEtaMinutes: 30,
			stallMinutes: 10,
			maxRunMinutes: 90
		};
		try {
			const config = { driver: `${root}/driver`, repositories: {}, ...limits };
			expect(trackerHostLaunch(runtime.store, config).policy).toMatchObject(limits);
			expect(() => configuredLaunchRuntime(root, { launch: { maxRetries: -1 } })).toThrow();
			expect(() => configuredLaunchRuntime(root, { launch: { stallMinutes: 0 } })).toThrow();
		} finally {
			database.close();
		}
	}));

test('Gemini admission requires a native Antigravity binding and protects BuildFlexity deploys', () =>
	withTempDir('hnt-gemini-', (root) => {
		const { database, runtime } = configuredLaunchRuntime(root);
		const native = {
			agy: `${root}/agy`,
			codex: `${root}/codex`,
			claude: `${root}/claude`,
			profile: root
		};
		const config = {
			managed: { tmux: `${root}/tmux`, stateDirectory: root, trackerBinDirectory: root, native },
			repositories: {}
		};
		const route = { repo: `${root}/buildflexity`, platform: 'macos' } as const;
		const options = { config, routeFor: () => route, now: () => fixtureNow };
		const rung = {
			id: 'gemini-4-hydrogen',
			model: 'gemini-4-hydrogen',
			cli: 'gemini',
			effort: 'low'
		} as const;
		const intent = { token: 'mock', target: 'daniel-primary-mbp', source: 'manual' } as const;
		const item = {
			id: 'gemini0001',
			title: 'Update README',
			kind: 'task',
			status: 'open'
		} as const;
		try {
			const admit = trackerHostAdmission(runtime.store, options);
			expect(admit(item, intent, rung)).toBeNull();
			expect(admit({ ...item, title: 'Promote to preprod' }, intent, rung)).toContain(
				'BuildFlexity'
			);
			const unbound = trackerHostAdmission(runtime.store, {
				...options,
				config: { ...config, managed: { ...config.managed, native: { ...native, agy: undefined } } }
			});
			expect(unbound(item, intent, rung)).toContain('no configured native Antigravity CLI');
		} finally {
			database.close();
		}
	}));

function geminiModelFixture(root: string) {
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

test('the receiving native host picks Hydrogen for a due item without an explicit model', () =>
	withTempDir('hnt-gemini-due-', (root) => {
		const { database, runtime, config, item } = geminiModelFixture(root);
		const scheduled = { cli: 'codex', model: 'gpt-6.2-sol', effort: 'low' };
		const launch = { token: 'mock-due', target: runtime.store.node, source: 'due' } as const;
		try {
			const models = trackerHostModelPolicy(runtime.store, config, {
				now: () => Date.parse('2026-11-30T08:05:00Z')
			});
			expect(models.redirectPick({ ...item, launch }, scheduled)).toMatchObject({
				rung: { cli: 'gemini', model: 'gemini-4-hydrogen', effort: 'low' }
			});
			expect(
				models.redirectPick({ ...item, launch: { ...launch, target: 'harbor-mbp-2' } }, scheduled)
			).toBeNull();
			expect(models.pickModel(item, runtime.store.node)).toMatchObject({
				rung: { cli: 'gemini', model: 'gemini-4-hydrogen', effort: 'low' }
			});
		} finally {
			database.close();
		}
	}));

test('the Neon default uses a fresh quota observation and falls back to an available provider', () =>
	withTempDir('hnt-gemini-default-', (root) => {
		const { database, runtime, config, item } = geminiModelFixture(root);
		try {
			const file = join(root, 'model-status.md');
			writeFileSync(file, '## DEFAULT = GEMINI 4 NEON (current policy)\n');
			const at = Date.parse('2026-11-30T08:05:00Z');
			const neonModels = trackerHostModelPolicy(runtime.store, config, {
				now: () => at,
				ladderConfig: { autolaunch: { modelStatusFile: file } }
			});
			vi.stubEnv('HOME', root);
			expect(neonModels.pickModel(item, runtime.store.node)).toMatchObject({
				rung: { cli: 'codex' }
			});
			const directory = join(root, '.cache', 'harness', 'tracker-quota');
			mkdirSync(directory, { recursive: true, mode: 0o700 });
			writeFileSync(join(directory, 'gemini.json'), JSON.stringify([at, 75]), { mode: 0o600 });
			expect(neonModels.pickModel(item, runtime.store.node)).toMatchObject({
				rung: { cli: 'gemini', model: 'gemini-4-neon', effort: 'low' }
			});
			runtime.store.writeMeta({ autolaunch_quota_gemini: 'held', autolaunch_quota_codex: 'held' });
			expect(neonModels.pickModel(item, runtime.store.node)).toMatchObject({
				rung: { cli: 'claude' }
			});
		} finally {
			vi.unstubAllEnvs();
			database.close();
		}
	}));

test('a higher configured sample minimum keeps the first rung', () =>
	withTempDir('hnt-sample-', async (root) => {
		const fixture = configuredLaunchRuntime(root, { routing: { learning: { minSamples: 4 } } });
		try {
			seedFailedRuns(fixture.database, 'sonnet');
			expect(await launchFixtureItem(fixture, 'next200003')).toMatchObject({ rung: 'sonnet' });
		} finally {
			fixture.database.close();
		}
	}));
