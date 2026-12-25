import type { Fields } from './hub-evidence-controller.test.types';
import { test } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import type { EntityEvidenceResult } from '../../../desktop/src/models/verification-evidence/DesktopEvidence.types';
import { artifactLimit } from '../../../desktop/src/utils/reports-media/artifactMedia';
import {
	asked,
	bound,
	evidenceFixture,
	other,
	outsider,
	project,
	read,
	type EvidenceFixture
} from '../support/evidenceFixture';
import { sealRecord } from '../../../../src/utils/sealRecord';
import { clock, page, png, sha256, stored, verification } from '../support/evidenceRecords';
const tipOf = (f: EvidenceFixture) => asked(f.commits.changed, 'verified', 'current');

/** A request as the client sends it: a field that is null is left out of the address. */
function get(operation: string, fields: object): Request {
	const { projectId, ...query } = fields as Fields;
	const url = new URL(`https://fixture.example/api/projects/${projectId}/${operation}`);
	for (const [name, value] of Object.entries(query))
		if (value !== null && value !== undefined) url.searchParams.set(name, value);
	return new Request(url);
}
async function refused(f: EvidenceFixture, request: Request) {
	const response = await f.controller.handle(request);
	return [response.status, ((await response.json()) as { error: string }).error];
}

test('evidence is answered as JSON that is not stored by a browser', async () => {
	const f = evidenceFixture();
	const response = await f.controller.handle(get('evidence', tipOf(f)));
	expect(response.status).toBe(200);
	expect(response.headers.get('Cache-Control')).toBe('no-store');
	expect(response.headers.get('Content-Type')).toMatch(/^application\/json/);
	const result = (await response.json()) as EntityEvidenceResult;
	expect(result).toEqual(JSON.parse(JSON.stringify(await read(f, tipOf(f)))));
	expect(result.scope).toMatchObject({ mode: 'current', commit: f.commits.changed });
	expect(result.identity).toMatchObject({ projectId: project.id, ...f.pins });
});

test('an artifact is answered as its bytes, with the attested type and no sniffing', async () => {
	const f = evidenceFixture();
	const query = bound(await read(f, tipOf(f)), tipOf(f));
	const response = await f.controller.handle(get('artifact', query));
	expect(response.status).toBe(200);
	expect(response.headers.get('Content-Type')).toBe('image/png');
	expect(response.headers.get('Cache-Control')).toBe('no-store');
	expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
	expect(sha256(new Uint8Array(await response.arrayBuffer()))).toBe(query.sha256);
	// A capture without a viewport is asked for without that field, and so read as null.
	const kept = asked(f.commits.changed, 'main', 'commit', clock);
	const text = bound(await read(f, kept), kept);
	expect(text.viewport).toBeNull();
	const plain = await f.controller.handle(get('artifact', text));
	expect(plain.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
	expect(await plain.text()).toBe('tick\n');
});

test('nobody without a session or a membership reaches the source or the cache', async () => {
	const f = evidenceFixture();
	const query = bound(await read(f, tipOf(f)), tipOf(f));
	const [calls, reads] = [f.calls.length, f.reads.length];
	for (const who of [null, outsider]) {
		f.signIn(who);
		const expected = who ? [403, 'forbidden'] : [401, 'session-required'];
		expect(await refused(f, get('evidence', tipOf(f)))).toEqual(expected);
		expect(await refused(f, get('artifact', query))).toEqual(expected);
	}
	expect([f.calls.length, f.reads.length]).toEqual([calls, reads]);
});

test('every field of a read is checked, and what is not a field is never used', async () => {
	const f = evidenceFixture();
	const query = bound(await read(f, tipOf(f)), tipOf(f));
	const calls = f.calls.length;
	const scope: Fields[] = [
		{ entityId: 'Page.Titles' },
		{ entityId: '../page' },
		{ commit: 'main' },
		{ commit: query.commit.slice(0, 39) },
		{ branch: null },
		{ branch: 'b'.repeat(256) },
		{ mode: 'tip' },
		{ mode: null }
	];
	const capture: Fields[] = [
		{ side: 'both' },
		{ recordId: query.recordId.slice(0, 40) },
		{ scenarioId: 'titles/page' },
		{ state: 'Default' },
		{ evidenceId: '..' },
		{ viewport: 'desk top' },
		{ sha256: query.sha256.toUpperCase() },
		{ notesRevision: 'refs/notes/harness' },
		{ evidenceRevision: query.commit.slice(0, 12) }
	];
	for (const wrong of scope)
		expect(await refused(f, get('evidence', { ...tipOf(f), ...wrong }))).toEqual([
			400,
			'invalid-input'
		]);
	for (const wrong of [...scope, ...capture])
		expect(await refused(f, get('artifact', { ...query, ...wrong }))).toEqual([
			400,
			'invalid-input'
		]);
	expect(f.calls.length).toBe(calls);
	const extra = { ...query, path: '../../secret', url: 'https://example.invalid/x', kind: 'html' };
	const response = await f.controller.handle(get('artifact', extra));
	expect([response.status, response.headers.get('Content-Type')]).toEqual([200, 'image/png']);
});

test('each refusal has its own code and status', async () => {
	const f = evidenceFixture();
	const { changed, side } = f.commits;
	const query = bound(await read(f, tipOf(f)), tipOf(f));
	const stale = get('evidence', asked(changed, 'main', 'current'));
	expect(await refused(f, stale)).toEqual([409, 'evidence-stale']);
	const outside = get('evidence', asked(side, 'verified', 'commit'));
	expect(await refused(f, outside)).toEqual([404, 'evidence-unreadable']);
	const unknown = get('artifact', { ...query, notesRevision: 'f'.repeat(40) });
	expect(await refused(f, unknown)).toEqual([409, 'evidence-stale']);
	const unlisted = get('artifact', { ...query, sha256: 'a'.repeat(64) });
	expect(await refused(f, unlisted)).toEqual([404, 'artifact-refused']);
	const large = evidenceFixture({ screens: png('more', artifactLimit + 1) });
	const big = bound(await read(large, tipOf(large)), tipOf(large));
	expect(await refused(large, get('artifact', big))).toEqual([413, 'artifact-too-large']);
});

test('neither read is offered to a request that is not a GET', async () => {
	const f = evidenceFixture();
	for (const operation of ['evidence', 'artifact']) {
		const request = new Request(get(operation, tipOf(f)), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		});
		expect((await f.controller.handle(request)).status).toBe(405);
	}
	expect(objectReadsOf(f)).toBe(0);
});

function objectReadsOf(f: EvidenceFixture): number {
	return f.calls.filter((call) => call.startsWith('blob ')).length;
}

function measuredProject() {
	const f = evidenceFixture();
	const { id: previous, ...draft } = f.records.second.record;
	const navigation = {
		unit: page,
		metric: 'browser-navigation-ms',
		unitOfMeasure: 'ms',
		value: 1250,
		method: 'Whole route Chromium NavigationTiming through loadEventEnd',
		workload: 'default-1280x800',
		target: 'http' as const,
		profile: draft.profile.id,
		testedRevision: f.commits.changed,
		samples: 1,
		artifacts: []
	};
	const hash = 'a'.repeat(64),
		hashes = { manifest: hash, source: hash, contract: hash, runtime: hash };
	const record = sealRecord({
		...draft,
		components: [page, clock].map((unit) => ({
			unit,
			change: 'modified' as const,
			target: 'http' as const,
			...hashes,
			files: []
		})),
		measurements: [
			{ ...navigation, value: 9200, testedRevision: f.commits.root },
			{ ...navigation, value: 8300, unit: clock },
			{ ...navigation, value: 7100, metric: 'browser-js-heap-bytes', unitOfMeasure: 'bytes' },
			{ ...navigation, value: 6000, method: 'Whole fixture document NavigationTiming' },
			navigation,
			{ ...navigation, value: 800, workload: 'default-390x844' }
		]
	});
	expect(record.id).not.toBe(previous);
	const attached = stored(record, f.records.second.files);
	f.store.note(f.commits.changed, [verification(attached, f.store.add(attached))], true);
	return f;
}

test('snapshot reads Web navigation only for the authorized project, exact page and tested commit', async () => {
	const f = measuredProject();
	const selected = { projectId: project.id, branch: 'verified' };
	async function pages(fields: object) {
		const response = await f.controller.handle(get('snapshot', fields));
		expect(response.status).toBe(200);
		expect(response.headers.get('Cache-Control')).toBe('private, no-store');
		const { entities } = (await response.json()) as {
			entities: { id: string; pageSpeed?: unknown }[];
		};
		return entities.filter((row) => 'pageSpeed' in row).map(({ id, pageSpeed }) => [id, pageSpeed]);
	}
	expect(await pages(selected)).toEqual([[page, { loadSeconds: { Web: 1.25 } }]]);
	expect(await pages({ ...selected, branch: 'main', commit: f.commits.changed })).toEqual([
		[page, { loadSeconds: { Web: 1.25 } }]
	]);
	expect(await pages({ ...selected, branch: 'side', commit: f.commits.changed })).toEqual([
		[page, null]
	]);
	expect(await pages({ ...selected, projectId: other.id })).toEqual([[page, null]]);
	expect(await pages({ ...selected, commit: f.commits.root })).toEqual([[page, null]]);
	expect(await pages({ projectId: project.id, branch: 'main' })).toEqual([[page, null]]);
	for (const who of [null, outsider]) {
		f.signIn(who);
		expect((await f.controller.handle(get('snapshot', selected))).status).toBe(who ? 403 : 401);
	}
});
