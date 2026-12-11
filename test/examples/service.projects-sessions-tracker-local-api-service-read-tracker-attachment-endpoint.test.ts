import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readTrackerAttachmentEndpoint } from '../../src/services/projects-sessions/tracker-local-api-service/readTrackerAttachmentEndpoint';
import { storedTrackerAttachments } from '../../src/utils/projects-sessions/storedTrackerAttachments';

const unitId =
	'service.projects-sessions-tracker-local-api-service-read-tracker-attachment-endpoint';
const symbol = 'readTrackerAttachmentEndpoint';
const missing = { status: 404, body: { error: 'no such attachment' } };

function storedFixture() {
	const fields = storedTrackerAttachments([{ kind: 'doc', title: 'Notes', markdown: '# Hi' }]);
	const listed = JSON.parse(fields.attachments ?? '[]') as Array<{ id: string }>;
	return { fields, id: listed[0].id, listed: listed[0] };
}

function itemsFor(fields: Record<string, unknown>, sensitive: unknown = null) {
	return { resolve: vi.fn(() => ({ ...fields, sensitive })) };
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('returns-document: a listed document is served with its attachment', () => {
	const { fields, id, listed } = storedFixture();
	const items = itemsFor(fields);
	const parts = ['items', 'abc123', 'attachments', id];
	const result = readTrackerAttachmentEndpoint(items as never, parts);
	expect(result).toEqual({ status: 200, body: { attachment: listed, markdown: '# Hi' } });
	expect(items.resolve).toHaveBeenCalledWith('abc123');
	record('returns-document', [
		{ name: 'listed document id is served', input: parts, output: result }
	]);
});

test('other-route: another verb or a missing id is not handled', () => {
	const { fields, id } = storedFixture();
	const items = itemsFor(fields);
	const notesParts = ['items', 'abc123', 'notes', id];
	const bareParts = ['items', 'abc123', 'attachments'];
	const notes = readTrackerAttachmentEndpoint(items as never, notesParts);
	const bare = readTrackerAttachmentEndpoint(items as never, bareParts);
	expect(notes).toBeUndefined();
	expect(bare).toBeUndefined();
	expect(items.resolve).not.toHaveBeenCalled();
	record('other-route', [
		{ name: 'other verb is not handled', input: notesParts, output: notes ?? null },
		{ name: 'missing attachment id is not handled', input: bareParts, output: bare ?? null }
	]);
});

test('unknown-id: an unknown attachment id is 404', () => {
	const { fields } = storedFixture();
	const items = itemsFor(fields);
	const parts = ['items', 'abc123', 'attachments', 'f'.repeat(64)];
	const result = readTrackerAttachmentEndpoint(items as never, parts);
	expect(result).toEqual(missing);
	record('unknown-id', [{ name: 'unknown id is 404', input: parts, output: result }]);
});

test('sensitive-hidden: a sensitive item never serves documents', () => {
	const { fields, id } = storedFixture();
	const items = itemsFor(fields, 1);
	const parts = ['items', 'abc123', 'attachments', id];
	const result = readTrackerAttachmentEndpoint(items as never, parts);
	expect(result).toEqual(missing);
	record('sensitive-hidden', [
		{ name: 'sensitive item hides a listed document', input: parts, output: result }
	]);
});

test('resolve-error-propagates: item lookup errors propagate', () => {
	const { id } = storedFixture();
	const items = {
		resolve: vi.fn(() => {
			throw new Error('no item "zz"');
		})
	};
	const parts = ['items', 'zz', 'attachments', id];
	let error: unknown;
	try {
		readTrackerAttachmentEndpoint(items as never, parts);
	} catch (caught) {
		error = caught;
	}
	expect((error as Error).message).toBe('no item "zz"');
	record('resolve-error-propagates', [
		{ name: 'unknown item throws its lookup error', input: parts, error: (error as Error).message }
	]);
});
