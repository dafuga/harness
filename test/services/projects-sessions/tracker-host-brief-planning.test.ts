import { expect, test } from 'vitest';
import type { TrackerItem } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository.types';
import { formatTrackerHostBrief } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostBrief';

const item = {
	id: 'abcdef1234',
	title: 'Ship planning stage brief',
	notes: 'Follow the planning stages.',
	notes_log: [],
	agent: 'harness'
} as unknown as TrackerItem;

test('session briefs include planning stage instructions', () => {
	const brief = formatTrackerHostBrief(item, 'Finish.');
	expect(brief).toContain('Current planning stage: idea');
	expect(brief).toMatch(
		/tracker artifact abcdef idea[\s\S]*tracker stage abcdef detail[\s\S]*main-page designs[\s\S]*tracker stage abcdef design[\s\S]*every page[\s\S]*tracker stage abcdef build[\s\S]*tracker artifact abcdef build/
	);
	expect(
		formatTrackerHostBrief({ ...item, stage: 'detail' }, 'Finish.', { recovery: true })
	).toContain('Current planning stage: detail');
});
