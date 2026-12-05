import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	trackerHostAdmission,
	trackerHostSessionCap
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostAdmission';
import { trackerHostModelPolicy } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostModelPick';
import { fixtureNow } from '../../support/trackerLaunchConfigFixture';
import { withTempDir } from '../../support/temporary';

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
