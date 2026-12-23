// @harness-uid u_budpszec7i
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { withPostgres, sqlite } from './DesignFactory.database';
import { out, listen, service, keys, withSqlite, seedDatabase, owner } from './DesignFactory.databaseServer';
import type { RecordDatabase, SavedPreferences } from './DesignFactory.database.types';

import { defaultPlan } from './UIBuildFactory.build';
import { wire, initial, primary, baseFields } from './DesignFactory.event';

async function transportChecks(db: RecordDatabase, browser: import('playwright').Browser) {
	for (const mode of ['client', 'signal', 'value']) {
		const plan = defaultPlan();
		const local = mode === 'client';
		const sendValue = mode === 'value';
		const fields = baseFields.map((f) =>
			local && f.name === 'reverseOrder' ? { ...f, location: 'client' } : f
		);
		plan.actions = wire(
			{
				[primary]: {
					...initial,
					target: 'reverseOrder',
					save: sendValue,
					sendValue,
					serverClick: local ? 'none' : 'ButtonReceiptFactory',
					serverChange: 'none'
				}
			},
			undefined,
			fields
		);
		const host = listen(db, owner, plan);
		const page = await browser.newPage();
		page.setDefaultTimeout(4500);
		try {
			const before = db.read<SavedPreferences>(keys.state)!;
			const requests: Record<string, unknown>[] = [];
			page.on('request', (req) => {
				if (req.method() === 'POST') requests.push(req.postDataJSON());
			});
			await page.goto(host.url.toString());
			await page.waitForSelector('body[data-ready=database]');
			const state = JSON.parse(
				await page
					.locator('#connection')
					.textContent()
					.then((s) => s!)
			);
			if (local) assert(!Object.hasOwn(state.user, 'reverseOrder'));
			await page.getByRole('button', { name: /Reverse order · Off/ }).click();
			await page.getByRole('button', { name: /Reverse order · On/ }).waitFor();
			if (!local) await page.getByText(/test DB · Saved/).waitFor();
			assert.equal(requests.length, local ? 0 : 1);
			const after = db.read<SavedPreferences>(keys.state)!;
			if (local) assert.deepEqual(after, before);
			else {
				assert.deepEqual(Object.keys(requests[0]!).sort(), [
					'control',
					'id',
					'operation',
					'revision',
					...(sendValue ? ['value'] : [])
				]);
				assert.equal(requests[0]!.value, sendValue ? true : undefined);
				assert.equal(after.payload.user.reverseOrder, sendValue);
			}
			const forged = {
				operation: 'plans.preference',
				control: primary,
				id: 'forged',
				revision: after.revision
			};
			const servicePlan = service(db, plan);
			assert.equal(
				(await servicePlan.query({ ...forged, privateNote: 'hidden' }, owner)).status,
				400
			);
			assert.equal(
				(await servicePlan.query(sendValue ? forged : { ...forged, value: true }, owner)).status,
				403
			);
			assert.deepEqual(db.read(keys.state), after);
		} finally {
			await page.close();
			await host.stop(true);
		}
	}
	console.log(db.engine + ' · verified browser requests for local, event and selected value modes');
}

async function suite(open: () => RecordDatabase) {
	const db = open();
	const engine = db.engine;
	const browser = await chromium.launch();
	try {
		seedDatabase(db);
		const app = service(db);
		const before = db.read<SavedPreferences>(keys.state)!;
		const denied = { ...owner, grants: ['plans:read'] };
		const command = {
			operation: 'plans.preference',
			control: 'ListRow.buttonTapped',
			id: 'denied',
			revision: 0
		};
		assert.equal((await app.query(command, denied)).status, 403);
		assert.equal((await app.query({ ...command, owner: 'other' }, owner)).status, 400);
		const rejected = await app.render(denied);
		assert.equal(rejected.status, 403);
		assert.equal(await rejected.text(), 'Access denied');
		assert.equal(
			(await app.query({ operation: 'plans', select: ['title', 'stepProgress'] }, denied)).status,
			200
		);
		assert.equal((await app.query(command, { ...owner, workspace: 'another' })).status, 403);
		assert.deepEqual(db.read(keys.state), before);
		const host = listen(db);
		let event: typeof command;
		try {
			const page = await browser.newPage({ viewport: { width: 1280, height: 840 } });
			page.setDefaultTimeout(6000);
			const errors: string[] = [];
			page.on('pageerror', (e) => errors.push(e.message));
			page.on('console', (msg) => {
				if (/hydration|mismatch/i.test(msg.text())) errors.push(msg.text());
			});
			const url = host.url.toString();
			const response = await page.goto(url);
			if (response?.status() !== 200) throw Error('SSR failed ' + response?.status());
			await page.waitForSelector('body[data-ready=database]');
			const cards = page.locator('[data-part=PlanCard]');
			assert.equal(await cards.count(), 8);
			const sent = page.waitForResponse((r) => r.url().endsWith('/query'));
			await page.getByRole('button', { name: /Waiting only · Off/ }).click();
			const result = await sent;
			assert.equal(result.status(), 200);
			event = result.request().postDataJSON();
			await page.getByText(/test DB · Saved/).waitFor();
			assert.equal(await cards.count(), 3);
			await page.reload();
			await page.getByRole('button', { name: /Waiting only · On/ }).waitFor();
			assert.equal(await cards.count(), 3);
			await page.screenshot({ path: out + '/' + engine + '.png' });
			const noJS = await browser.newPage({ javaScriptEnabled: false });
			await noJS.goto(url);
			assert.equal(await noJS.locator('[data-part=PlanCard]').count(), 3);
			await noJS.close();
			assert.deepEqual(errors, []);
		} finally {
			await host.stop(true);
		}
		const other = open();
		try {
			const replay = service(other);
			const same = await replay.query(event, owner);
			assert('duplicate' in same && same.duplicate);
			assert.equal((await replay.query({ ...event, id: 'stale' }, owner)).status, 409);
			const saved = other.read<SavedPreferences>(keys.state)!;
			assert.equal(saved.revision, 1);
			assert.equal(saved.payload.user.waitingOnly, true);
			assert.equal(saved.payload.receipts.length, 1);
			assert.equal(saved.payload.history.length, 1);
			assert.equal(saved.payload.journal.length, 1);
			assert.equal(db.replace(keys.state, 0, before.payload), false);
			assert.deepEqual(db.read(keys.state), saved);
			const special = "quote' + newline\n日";
			other.create(special, { label: special });
			assert.deepEqual(other.read(special)?.payload, { label: special });
		} finally {
			other.close();
		}
		await transportChecks(db, browser);
		console.log(
			engine +
				' · query, denial, browser mutation, reload, SSR without JS, fresh connection, receipt replay and stale update passed'
		);
	} finally {
		db.close();
		await browser.close();
	}
}
if (process.argv[2] && !['sqlite', 'postgresql'].includes(process.argv[2]))
	throw Error('Unknown database');
if (!process.argv[2] || process.argv[2] === 'sqlite') await withSqlite(suite);
if (!process.argv[2] || process.argv[2] === 'postgresql') await withPostgres(suite);
const empty = sqlite(out + '/plans-test.sqlite');
try {
	assert.equal(empty.read(keys.state), null);
	assert.equal(empty.read(keys.rows), null);
} finally {
	empty.close();
}
console.log('Test fixtures removed. Empty SQLite schema ready.');
