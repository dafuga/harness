import type { NucOfflineItem } from '../src/services/projects-sessions/nuc-offline-worker/nucOfflinePolicy.types';
import type {
	TrackerHubJournalEntry,
	TrackerHubOperation
} from '../src/services/projects-sessions/TrackerHubSyncService.types';

export const MOCK_DB_ID = '73cea478-023e-4957-a660-f666f0dfd7a3';

export function createMockPrimary(dbId: string, seed: TrackerHubJournalEntry) {
	const entries: TrackerHubJournalEntry[] = [seed];
	const seen = new Set([seed.op_id]);
	let max = seed.seq;
	return {
		dbId,
		entries,
		maxSeq: () => max,
		applyOps(ops: readonly TrackerHubOperation[]) {
			let applied = 0;
			for (const op of ops) {
				if (seen.has(op.op_id)) continue;
				seen.add(op.op_id);
				max += 1;
				entries.push({ ...op, seq: max });
				applied += 1;
			}
			return applied;
		}
	};
}

export function mockCandidates(): NucOfflineItem[] {
	return [
		{
			id: 'mockharness1',
			title: 'Harness: mock offline NUC verification task',
			status: 'open',
			project: 'harness'
		},
		{
			id: 'mockbf1',
			title: 'BF: must never run on dcnuc3',
			status: 'open',
			project: 'buildflexity'
		},
		{
			id: 'mockharbor1',
			title: 'Harbor: must never run on dcnuc3',
			status: 'open',
			project: 'harbor'
		},
		{
			id: 'mockpersonal1',
			title: 'Personal: must never run on dcnuc3',
			status: 'open',
			project: 'personal'
		}
	];
}

export function mockSeedEntry(): TrackerHubJournalEntry {
	return {
		op_id: '001797520000001-000001-daniel-primary-mbp',
		hlc: '001797520000001-000001-daniel-primary-mbp',
		node: 'daniel-primary-mbp',
		item_id: 'mockharness1',
		fields: {
			title: 'Harness: mock offline NUC verification task',
			status: 'open',
			project: 'harness'
		},
		actor: 'daniel-primary-mbp',
		seq: 1
	};
}

export function mockRehearsalOps(itemId: string, model: string): TrackerHubOperation[] {
	return [
		{
			op_id: '001797520005000-000001-dcnuc3',
			hlc: '001797520005000-000001-dcnuc3',
			node: 'dcnuc3',
			item_id: itemId,
			fields: { status: 'in_progress', note: `Started on dcnuc3 with ${model}` },
			actor: 'dcnuc3'
		},
		{
			op_id: '001797520006000-000002-dcnuc3',
			hlc: '001797520006000-000002-dcnuc3',
			node: 'dcnuc3',
			item_id: itemId,
			fields: { status: 'done', note: 'Mock offline NUC rehearsal succeeded' },
			actor: 'dcnuc3'
		}
	];
}
