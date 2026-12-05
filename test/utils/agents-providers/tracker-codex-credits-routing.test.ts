import { expect, test } from 'vitest';
import { pickTrackerModel } from '../../../src/utils/agents-providers/pickTrackerModel';
import { redirectTrackerRung } from '../../../src/utils/agents-providers/redirectTrackerRung';

const terra = 'gpt-6.1-terra';
const sol = 'gpt-6.2-sol';
const now = Date.parse('2026-11-28T12:00:00Z');
const exhausted = { now, codexExhausted: true };
const covered = { ...exhausted, codexCreditsModel: terra };
const item = { title: 'Add the synthetic export view' };
const queued = (model: string) => ({ cli: 'codex' as const, model, effort: 'medium' });

test('past the limit a queued Terra run keeps its model only under the allowance', () => {
	expect(redirectTrackerRung(item, queued(terra), covered)).toBeNull();
	expect(redirectTrackerRung(item, queued(sol), covered)?.rung.cli).not.toBe('codex');
	expect(redirectTrackerRung(item, queued(terra), exhausted)?.rung.cli).not.toBe('codex');
});

test('past the limit a saved Terra pin is switched only without the allowance', () => {
	const pinned = (model: string) => ({ ...item, model: `${model}:medium` });
	expect(pickTrackerModel(pinned(terra), covered).rung.model).toBe(terra);
	expect(pickTrackerModel(pinned(sol), covered).rung.cli).not.toBe('codex');
	expect(pickTrackerModel(pinned(terra), exhausted).rung.cli).not.toBe('codex');
});

test('past the limit automatic computer use stays on a covered Terra', () => {
	const computer = { title: 'Click through the settings screen', task_type: 'computer-use' };
	const picked = pickTrackerModel(computer, covered);
	expect(picked.taskType).toBe('computer-use');
	expect(picked.rung.model).toBe(terra);
	expect(pickTrackerModel(computer, exhausted).rung.cli).not.toBe('codex');
	expect(pickTrackerModel(item, covered).rung.cli).not.toBe('codex');
});
