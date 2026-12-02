import { expect, test } from 'vitest';
import { formatTrackerHostBrief } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostBrief';
import type { TrackerItem } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository.types';

const baseItem = {
	id: 'abcdef1234567890',
	notes: 'Create desktop and mobile artboards.',
	notes_log: [],
	sensitive: false
} as unknown as TrackerItem;

test('design items receive a lean brief with design kit, deliver command, and no non-design boilerplate', () => {
	const designItem = { ...baseItem, title: 'Design: weather card sibling states' };
	const codeItem = { ...baseItem, title: 'Implement weather card component' };
	const designBrief = formatTrackerHostBrief(designItem, 'Finish by running tracker done.');
	const codeBrief = formatTrackerHostBrief(codeItem, 'Finish by running tracker done.');

	expect(designBrief.length).toBeLessThan(codeBrief.length * 0.6);
	expect(designBrief).toContain('designs/_kit/');
	expect(designBrief).toContain('harness design deliver');
	expect(designBrief).toContain('Fewer, fuller edits');
	expect(designBrief).toContain('Fable core, cheaper variants');
	expect(designBrief).toContain('Design tier: variant');
	expect(designBrief).not.toContain('## Automation Chrome');
	expect(designBrief).not.toContain('## Mock mode for costly app tests');
	expect(designBrief).not.toContain('## Work on another computer');
});
