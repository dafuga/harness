import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { MacTrackerInboxService } from '../../packages/desktop/src/lib/development-tooling/desktop-initialization/MacTrackerInboxService';
import type { TrackerInboxReadInput } from '../../packages/desktop/src/lib/development-tooling/desktop-initialization/MacTrackerInboxService.types';

const unitId =
	'desktop.module.development-tooling-desktop-initialization-mac-tracker-inbox-service';
const symbol = 'MacTrackerInboxService';
const invalidInput = {
	code: 'invalidInput',
	freshness: 'current',
	lastSyncedAt: null,
	partial: false
};

test('Refuses an overlong search without reading Tracker', async () => {
	const service = new MacTrackerInboxService();
	const state = 'refuses-an-overlong-search-without-reading-tracker';
	const input = {
		operation: 'search',
		query: 'x'.repeat(161)
	} satisfies TrackerInboxReadInput;
	const output = await service.read(input);
	expect(output).toEqual({
		code: 'invalidInput',
		freshness: 'current',
		lastSyncedAt: null,
		partial: false
	});
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		{ name: 'read search with a 161-character query', input, output }
	]);
});

test('Refuses an unsafe detail id or unknown operation', async () => {
	const service = new MacTrackerInboxService();
	const state = 'refuses-an-unsafe-detail-id-or-unknown-operation';
	const detailInput = {
		operation: 'detail',
		id: 'Bad/ID'
	} satisfies TrackerInboxReadInput;
	const unknownInput = {} satisfies TrackerInboxReadInput;
	const detailOutput = await service.read(detailInput);
	const unknownOutput = await service.read(unknownInput);
	expect(detailOutput).toEqual(invalidInput);
	expect(unknownOutput).toEqual(invalidInput);
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		{ name: 'read detail with an unsafe id', input: detailInput, output: detailOutput },
		{ name: 'read with no operation', input: unknownInput, output: unknownOutput }
	]);
});

test('Refuses malformed writes before any request', async () => {
	const service = new MacTrackerInboxService();
	const state = 'refuses-malformed-writes-before-any-request';
	const unknownAction = {
		action: 'delete' as never,
		id: 'abc123',
		text: 'x',
		revision: null
	};
	const unsafeId = { action: 'note', id: 'ABC', text: 'x', revision: null } as const;
	const unarmedTap = { action: 'done', id: 'abc123', text: 'x' } as const;
	const unknownOutput = await service.write(unknownAction);
	const unsafeOutput = await service.write(unsafeId);
	const unarmedOutput = await service.write(unarmedTap);
	expect(unknownOutput).toMatchObject({ code: 'invalidInput', freshness: 'current' });
	expect(unsafeOutput).toMatchObject({ code: 'invalidInput', freshness: 'current' });
	expect(unarmedOutput).toMatchObject({ code: 'invalidInput', freshness: 'current' });
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		{ name: 'write with an unknown action', input: unknownAction, output: unknownOutput },
		{ name: 'write with an unsafe item id', input: unsafeId, output: unsafeOutput },
		{ name: 'write done without an armed reminder', input: unarmedTap, output: unarmedOutput }
	]);
});
