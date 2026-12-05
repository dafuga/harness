import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	trackerHostAdmission,
	trackerHostSessionCap
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostAdmission';
import { trackerHostModelPolicy } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostModelPick';
import { configuredLaunchRuntime, fixtureNow } from '../../support/trackerLaunchConfigFixture';
import { withTempDir } from '../../support/temporary';

function nativeGeminiPaths(root: string) {
	return {
		agy: `${root}/agy`,
		codex: `${root}/codex`,
		claude: `${root}/claude`,
		profile: root
	};
}

test('Gemini admission requires a native Antigravity binding and protects BuildFlexity deploys', () =>
	withTempDir('hnt-gemini-', (root) => {
		const { database, runtime } = configuredLaunchRuntime(root);
		const native = nativeGeminiPaths(root);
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
			native: nativeGeminiPaths(root)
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
				platform: 'darwin',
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

test('Antigravity partner quota precedes Codex, Claude and Gemini in that order', () =>
	withTempDir('hnt-antigravity-default-', (root) => {
		const { database, runtime, config, item } = geminiModelFixture(root);
		try {
			const file = join(root, 'model-status.md');
			writeFileSync(file, '## DEFAULT = ANTIGRAVITY CLAUDE AND GPT\n');
			vi.stubEnv('HOME', root);
			const at = Date.parse('2026-12-04T13:00:00Z');
			const models = trackerHostModelPolicy(runtime.store, config, {
				now: () => at,
				platform: 'darwin',
				ladderConfig: { autolaunch: { modelStatusFile: file } }
			});
			const directory = join(root, '.cache', 'harness', 'tracker-quota');
			mkdirSync(directory, { recursive: true, mode: 0o700 });
			const publish = (name: string, left: number) =>
				writeFileSync(join(directory, name + '.json'), JSON.stringify([at, left]), { mode: 0o600 });
			const pick = () => models.pickModel(item, runtime.store.node);
			publish('gemini', 0);
			publish('antigravity-claude-gpt', 70);
			expect(pick()).toMatchObject({
				rung: { cli: 'gemini', model: 'antigravity-claude-sonnet-5-5' }
			});
			expect(models.pickModel({ ...item, task_type: 'design' }, runtime.store.node)).toMatchObject({
				rung: { cli: 'claude', id: 'fable' }
			});
			publish('antigravity-claude-gpt', 0);
			publish('gemini', 90);
			expect(pick()).toMatchObject({ rung: { cli: 'codex', id: 'sol' } });
			runtime.store.writeMeta({ autolaunch_quota_codex: 'held' });
			expect(pick()).toMatchObject({ rung: { cli: 'claude', id: 'sonnet' } });
			runtime.store.writeMeta({ autolaunch_quota_claude: 'held' });
			expect(pick()).toMatchObject({ rung: { cli: 'gemini', model: 'gemini-4-neon' } });
		} finally {
			vi.unstubAllEnvs();
			database.close();
		}
	}));

test('a Linux host, which has no quota publisher, still takes the Neon default unless held', () =>
	withTempDir('hnt-gemini-linux-', (root) => {
		const { database, runtime, config, item } = geminiModelFixture(root);
		try {
			const file = join(root, 'model-status.md');
			writeFileSync(file, '## DEFAULT = GEMINI 4 NEON (current policy)\n');
			vi.stubEnv('HOME', root);
			const models = trackerHostModelPolicy(runtime.store, config, {
				now: () => Date.parse('2026-11-30T08:05:00Z'),
				platform: 'linux',
				ladderConfig: { autolaunch: { modelStatusFile: file } }
			});
			expect(models.pickModel(item, runtime.store.node)).toMatchObject({
				rung: { cli: 'gemini', model: 'gemini-4-neon', effort: 'low' }
			});
			runtime.store.writeMeta({ autolaunch_quota_gemini: 'held' });
			expect(models.pickModel(item, runtime.store.node)).toMatchObject({ rung: { cli: 'codex' } });
		} finally {
			vi.unstubAllEnvs();
			database.close();
		}
	}));
const nucRestrictions = [
	{ project: 'another-project' },
	{ agent: 'Restricted Project' },
	{ notes: 'Brief for Restricted Contact' },
	{ adapter_instructions: 'Follow up with Restricted Contact' }
];

test('dcnuc3 defaults to a six-session cap and admits Claude for eligible work', () =>
	withTempDir('hnt-nuc-cap-', (root) => {
		const database = new DatabaseSync(':memory:');
		ensureTrackerRunSchema(database);
		const store = new TrackerPersistenceService(database, 'dcnuc3', { now: () => fixtureNow });
		const native = nativeGeminiPaths(root);
		const config = {
			managed: { tmux: `${root}/tmux`, stateDirectory: root, trackerBinDirectory: root, native },
			repositories: {}
		};
		const route = { repo: `${root}/harness`, platform: 'linux', nativeBackend: true } as const;
		const item = {
			id: 'nuc0000001',
			title: 'Fix parser',
			project: 'harness',
			kind: 'task',
			status: 'open'
		} as const;
		const intent = { token: 'mock', target: 'dcnuc3', source: 'manual' } as const;
		const claudeRung = { id: 'sonnet', model: 'sonnet', cli: 'claude', effort: 'medium' } as const;
		const codexRung = { id: 'sol', model: 'gpt-6.2-sol', cli: 'codex', effort: 'medium' } as const;
		try {
			vi.stubEnv('TRACKER_NUC_EXCLUDED_TERMS', 'Restricted Project,Restricted Contact');
			expect(trackerHostSessionCap('dcnuc3', config)).toBe(6);
			expect(trackerHostSessionCap('dcnuc3', { ...config, maxConcurrent: 4 })).toBe(4);
			expect(trackerHostSessionCap('daniel-primary-mbp', config)).toBe(20);
			const admit = trackerHostAdmission(store, {
				config: { driver: `${root}/driver`, repositories: {} },
				routeFor: () => route,
				now: () => fixtureNow
			});
			expect(admit(item, intent, claudeRung)).toBeNull();
			for (const fields of nucRestrictions)
				expect(admit({ ...item, ...fields }, intent, codexRung)).toBe(
					'Work is outside the configured scope for dcnuc3'
				);
			expect(admit(item, intent, codexRung)).toBeNull();
			const file = join(root, 'model-status.md');
			writeFileSync(file, '## DEFAULT = GEMINI 4 NEON (current policy)\n');
			store.appendLocal({
				itemId: item.id,
				fields: { title: item.title, status: 'open', kind: 'task' }
			});
			store.writeMeta({ autolaunch_quota_gemini: 'held', autolaunch_quota_codex: 'held' });
			const models = trackerHostModelPolicy(store, config, {
				now: () => Date.parse('2026-11-30T08:05:00Z'),
				platform: 'linux',
				ladderConfig: { autolaunch: { modelStatusFile: file } }
			});
			expect(models.pickModel(item, 'dcnuc3')).toMatchObject({ rung: { cli: 'claude' } });
		} finally {
			database.close();
		}
	}));
