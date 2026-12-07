import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	trackerAntigravityModels,
	trackerAntigravityQuotaRefresh,
	trackerAntigravitySonnetAvailable
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerQuotaReading';
import type { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { withTempDir } from '../../support/temporary';

const usage = JSON.stringify({
	status: 'SUCCESS',
	response: ['Gemini Models', 'Claude and GPT models']
		.flatMap((group) =>
			['Weekly Limit Remaining', 'Five Hour Limit Remaining'].map((w) => `${group}\t${w}\t50%`)
		)
		.join('\n')
});

function memoryStore() {
	const meta = new Map<string, string>();
	return {
		getMeta: (key: string) => meta.get(key) ?? null,
		writeMeta: (values: Record<string, string>) =>
			Object.entries(values).forEach(([key, value]) => meta.set(key, value))
	} as unknown as TrackerPersistenceService;
}

/** MOCK agy: answers usage and models from fixtures, with no network or account. */
function mockAgy(directory: string, models: string) {
	const agy = join(directory, 'agy');
	const program = `const [command] = process.argv.slice(2);
process.stdout.write(command === 'usage' ? ${JSON.stringify(usage)} : ${JSON.stringify(models)});`;
	writeFileSync(agy, `#!${process.execPath}\n${program}\n`, { mode: 0o700 });
	return agy;
}

test('the once-a-minute agy refresh keeps a fresh model listing for launches', () =>
	withTempDir('agy-models-', async (directory) => {
		const store = memoryStore();
		let now = 1_000_000;
		const listing = ['gemini-4-hydrogen-low  Gemini 4 Hydrogen (Low)', 'claude-sonnet-5-5-low x'];
		const agy = mockAgy(directory, `${listing.join('\n')}\n`);
		const refresh = trackerAntigravityQuotaRefresh(store, agy, {
			now: () => now,
			partnerRefilled: () => undefined
		});
		await refresh(new AbortController().signal);
		expect(trackerAntigravityModels(store, now)).toEqual([
			'gemini-4-hydrogen-low',
			'claude-sonnet-5-5-low'
		]);
		expect(trackerAntigravitySonnetAvailable(store, now)).toBe(false);
		now += 11 * 60_000;
		expect(trackerAntigravityModels(store, now)).toBeUndefined();
	}));
