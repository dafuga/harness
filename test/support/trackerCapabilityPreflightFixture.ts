import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, vi } from 'vitest';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import type { TrackerHostLaunchPort } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerHostModelPolicy } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostModelPick';
import { trackerHostRunner } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostRunner';
import {
	preflightTrackerCapabilities,
	type TrackerWorkerCapabilityProfile
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerWorkerCapabilities';
import {
	fixturePolicy,
	liveEvidence,
	primary,
	recorded,
	sampleId,
	type started
} from './trackerDispatcherFixture';

const now = () => 1780000000000;
export const qaTitle = 'BF: feed live QA rounds export into qa:snapshot';
export const mapQaTitle = `buildflexity#4715: ${qaTitle}`;

function createQaStore(input: {
	root: string;
	node: string;
	title: string;
	model: string | null;
	notes?: string;
}) {
	const { root, node, title, model, notes } = input;
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const statusFile = join(root, 'model-status.md');
	writeFileSync(
		statusFile,
		'## EMBER DOES EVERYTHING NOT SUPER HARD; DEPLOYS = OPUS ONLY (CURRENT)\n- Map escape keywords: security\n'
	);
	const store = new TrackerPersistenceService(db, node, { now });
	store.appendLocal({
		itemId: sampleId,
		fields: {
			title,
			...(notes ? { notes } : {}),
			kind: 'task',
			status: 'open',
			project: 'buildflexity',
			owner: 'Chief of Staff',
			computer: node,
			...(model ? { model, explicit_model: model } : {})
		}
	});
	return { store, statusFile };
}

export function qaSnapshotDispatch(
	root: string,
	options: {
		node?: string;
		title?: string;
		notes?: string;
		model?: string | null;
		capabilities?: TrackerWorkerCapabilityProfile;
	} = {}
) {
	const { node = primary, title = qaTitle, notes, model = 'gemini-4-neon:medium' } = options;
	let active = options.capabilities ?? {};
	const { store, statusFile } = createQaStore({ root, node, title, model, notes });
	const repo = new TrackerDispatchRepository(store, {
		due: () => ({ enabled: true, paused: false })
	});
	const models = trackerHostModelPolicy(store, {} as Parameters<typeof trackerHostModelPolicy>[1], {
		now,
		ladderConfig: { autolaunch: { modelStatusFile: statusFile } }
	});
	const policy = fixturePolicy(now, {
		...models,
		node,
		recoverDroppedSessions: true,
		preflightCapabilities: (item, target) => preflightTrackerCapabilities(item, target, active)
	});
	const dispatcher = new TrackerDispatcherService(repo, policy);
	const start = vi.fn<TrackerHostLaunchPort['start']>(async ({ itemId, key, queuedAt }) => ({
		status: 'started',
		session: { itemId, key, id: `fixture-${key}`, state: 'live', startedAt: queuedAt }
	}));
	const { runner } = trackerHostRunner(
		store,
		{ start, inspect: async () => [] },
		() => ({ repo: root, platform: 'macos' }),
		{ now }
	);
	const scheduler = new TrackerDispatchSchedulerService(repo, dispatcher, { policy, runner });
	return {
		dispatcher,
		repo,
		store,
		scheduler,
		start,
		setCapabilities: (next: TrackerWorkerCapabilityProfile) => (active = next)
	};
}

export async function failEmberWith402(
	dispatcher: TrackerDispatcherService,
	start: ReturnType<typeof started>
) {
	const live = recorded(
		await dispatcher.record(sampleId, start.run, { type: 'session', session: liveEvidence(start) })
	).run;
	return recorded(
		await dispatcher.record(sampleId, live, {
			type: 'monitor',
			session: 'exited',
			exitCode: 1,
			diagnostic: 'Error: Muse HTTP 402 billing_error'
		})
	);
}
