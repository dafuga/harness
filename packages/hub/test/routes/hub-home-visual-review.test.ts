import { expect, test } from 'vitest';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { OTHER, overviewFixture } from '../support/trackerOverviewFixture';
import { homeRequest } from '../support/hubHomeFixture';
test('only the owner browser can decide a visual difference', async () => {
	const f = overviewFixture();
	const owner = await f.browser(),
		other = await f.browser(OTHER),
		bearer = await f.native();
	const call = (session: { cookie?: string; bearer?: string }) =>
		serveHubHome(
			homeRequest('PUT', session, '?visual-review', { key: 'a'.repeat(64), action: 'approve' }),
			f.homeDeps()
		);
	expect((await call({})).status).toBe(404);
	expect((await call({ cookie: other })).status).toBe(404);
	expect((await call({ bearer })).status).toBe(400);
	expect((await call({ cookie: owner })).status).toBe(409);
});
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PNG } from 'pngjs';
import { syncVisualReview } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/visualReviews';
import { visualReview } from '../../src/routes/api/hub-home/homeVisualReview';
import type { HomeDeps } from '../../src/routes/api/hub-home/homePolicy.types';
import { reviewBody, submitReview } from '../../../../scripts/shared-checks/checkUnitReview';
import { digest } from '../../../../scripts/shared-checks/checkUnitReferences';
function setup() {
	const map = new Map<string, string>();
	const bucket = {
		async get(key: string) {
			const text = map.get(key);
			return text ? { text: async () => text, etag: 'abc' } : null;
		},
		async put(key: string, text: string, options: { onlyIf: { etagDoesNotMatch?: string } }) {
			if (options.onlyIf.etagDoesNotMatch && map.has(key)) return null;
			map.set(key, text);
			return { etag: 'abc' };
		}
	};
	const deps = { bucket, now: 100000 } as unknown as HomeDeps;
	return (body?: string, native = false, origin = 'https://test.example') =>
		visualReview(
			new Request('https://test.example/api/hub-home?visual-review', {
				method: body ? 'PUT' : 'GET',
				body,
				headers: { 'content-type': 'application/json', origin }
			}),
			deps,
			'fixture-owner',
			native
		);
}
const png = PNG.sync.write(new PNG({ width: 2, height: 2 }));
const bodyFor = (version = 'v1', part = 'task') =>
	reviewBody('page-TasksPage-default-phone', version, digest(part), digest('prototype'), [
		png,
		png,
		png
	]);
test.each(['approve', 'reject'])(
	'only the owner browser may %s the exact reviewed pixels',
	async (action) => {
		const dir = mkdtempSync(join(tmpdir(), 'review-'));
		try {
			const sibling = join(dir, 'sibling');
			writeFileSync(sibling, 'safe');
			const serve = setup(),
				body = bodyFor(),
				key = digest(body);
			expect(submitReview(body, dir)).toBe(false);
			const sync = () =>
				syncVisualReview(
					(b) => serve(b, true),
					'fixture-owner',
					() => true,
					dir
				);
			await sync();
			expect(await (await serve()).json()).toMatchObject({ key });
			const choice = JSON.stringify({ action, key });
			expect((await serve(choice, false, 'https://other.example')).status).toBe(403);
			await expect(serve(choice, true)).rejects.toThrow();
			expect((await serve(JSON.stringify({ action, key: digest('old') }))).status).toBe(409);
			expect((await serve(choice)).ok).toBe(true);
			expect((await serve(choice)).status).toBe(409);
			await sync();
			expect(submitReview(body, dir)).toBe(action === 'approve');
			expect(submitReview(bodyFor('v2'), dir)).toBe(false);
			expect(submitReview(bodyFor('v1', 'change'), dir)).toBe(false);
			expect(readFileSync(sibling, 'utf8')).toBe('safe');
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	}
);

test.each(['approve', 'reject'])(
	'build decision %s never grants a design tolerance',
	async (action) => {
		const { approvedBuild } =
			await import('../../../../scripts/shared-checks/checkUnitBuildReference');
		const dir = mkdtempSync(join(tmpdir(), 'build-review-'));
		try {
			const request = {
				...JSON.parse(bodyFor()),
				build: { previous: null, design: digest('target'), match: 86 }
			};
			const body = JSON.stringify(request),
				key = digest(body),
				serve = setup();
			const sync = () =>
				syncVisualReview(
					(b) => serve(b, true),
					'fixture-owner',
					() => true,
					dir
				);
			expect(submitReview(body, dir)).toBe(false);
			await sync();
			expect(approvedBuild(request.id, dir)).toBeUndefined();
			expect((await serve(JSON.stringify({ action, key }))).ok).toBe(true);
			await sync();
			expect(submitReview(body, dir)).toBe(false);
			const baseline = approvedBuild(request.id, dir);
			if (action === 'approve') {
				expect(baseline?.image.equals(png)).toBe(true);
				expect(baseline?.design).toBe(request.build.design);
				writeFileSync(join(dir, key + '.pending'), body + ' ');
				expect(() => approvedBuild(request.id, dir)).toThrow('Invalid build approval');
			} else expect(baseline).toBeUndefined();
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	}
);

test('one owner review binds each initial page reference to its displayed bytes', async () => {
	const serve = setup();
	const make = (
		match: number,
		previous: string | null = null,
		id = 'page-PlansPage-default-phone'
	) => {
		const candidate = {
			...JSON.parse(bodyFor()),
			id,
			build: { previous, design: digest('design'), match }
		};
		return { candidate, action: 'approve', key: digest(JSON.stringify(candidate)) };
	};
	const choice = make(92);
	const body = JSON.stringify(choice);
	expect((await serve(body, false, 'https://other.example')).status).toBe(403);
	await expect(serve(body, true)).rejects.toThrow();
	for (const invalid of [
		make(89),
		make(95, digest('previous')),
		make(98, null, 'component-Other-default-phone'),
		{ ...choice, key: digest('wrong') }
	])
		expect((await serve(JSON.stringify(invalid))).status).toBe(409);
	expect((await serve(body)).ok).toBe(true);
	expect((await serve(body)).status).toBe(409);
	expect((await serve(JSON.stringify(make(96)))).status).toBe(409);
	const layout = make(90, null, 'component-AppShell-plans-default-phone');
	expect((await serve(JSON.stringify(layout))).ok).toBe(true);
	expect(await (await serve(JSON.stringify(choice.candidate), true)).json()).toMatchObject({
		key: choice.key,
		actor: 'fixture-owner',
		scope: 'build-reference'
	});
});

test('desktop receives approved batch pixels behind an unanswered difference', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'batch-'));
	try {
		const serve = setup();
		const candidate = {
			...JSON.parse(bodyFor()),
			build: { previous: null, design: digest('target'), match: 95 }
		};
		const body = JSON.stringify(candidate),
			key = digest(body);
		const blocked = bodyFor('unrelated');
		submitReview(blocked, dir);
		submitReview(body, dir);
		await serve(blocked, true);
		expect((await serve(JSON.stringify({ action: 'approve', key, candidate }))).ok).toBe(true);
		await syncVisualReview(
			(b) => serve(b, true),
			'fixture-owner',
			() => true,
			dir
		);
		const { approvedBuild } =
			await import('../../../../scripts/shared-checks/checkUnitBuildReference');
		expect(approvedBuild(candidate.id, dir)?.image.equals(png)).toBe(true);
		expect(await (await serve()).json()).toMatchObject({ key: digest(blocked) });
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
