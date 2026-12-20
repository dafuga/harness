import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { PersonalTasksStoreAdapter } from '../../src/adapters/networking-security/PersonalTasksStoreAdapter';

const owner = 'https://example.invalid|fixture';
const list = { version: 1, action: 'list' };
const create = { version: 1, action: 'create', id: randomUUID(), title: '  synthetic  ' };
const refused = { version: 1, status: 'refused' };
const unavailable = { version: 1, status: 'unavailable' };

async function fixture(cleanup: (fn: () => Promise<void>) => void) {
	const root = await mkdtemp(join(tmpdir(), 'private-tasks-'));
	cleanup(() => rm(root, { recursive: true, force: true }));
	const file = join(root, 'tasks');
	const values = new Map<string, string>();
	const encryption = {
		isEncryptionAvailable: () => true,
		getSelectedStorageBackend: () => 'gnome_libsecret',
		encryptString: vi.fn((value: string) => {
			const key = randomUUID();
			values.set(key, value);
			return Buffer.from(key);
		}),
		decryptString: vi.fn((value: Buffer) => values.get(value.toString())!)
	};
	const store = new PersonalTasksStoreAdapter(file, encryption);
	return { root, file, encryption, store };
}

test('only encrypted snapshots persist and replay never resets completion', async ({
	onTestFinished
}) => {
	const { file, root, encryption, store } = await fixture(onTestFinished);
	expect(await store.request(owner, list)).toEqual({ version: 1, status: 'ready', tasks: [] });
	expect(await readdir(root)).toEqual([]);
	const task = { id: create.id, title: 'synthetic', createdAt: expect.any(String), done: false };
	const ready = { version: 1, status: 'ready', tasks: [task] };
	expect(await store.request(owner, create)).toEqual(ready);
	expect((await stat(file)).mode & 0o777).toBe(0o600);
	expect(await readFile(file, 'utf8')).toEqual(
		encryption.encryptString.mock.results[0].value.toString()
	);
	const next = new PersonalTasksStoreAdapter(file, encryption);
	const complete = { ...list, action: 'complete', id: create.id };
	await next.request(owner, complete);
	expect(await next.request(owner, create)).toEqual({ ...ready, tasks: [{ ...task, done: true }] });
	expect(await next.request(owner, { ...complete, action: 'reopen' })).toEqual(ready);
	const before = await readFile(file);
	for (const input of [list, create, complete])
		expect(await next.request(owner + '2', input)).toEqual(refused);
	expect(await readFile(file)).toEqual(before);
	expect(await readdir(root)).toEqual(['tasks']);
});

test('parallel requests across instances preserve distinct creates and deduplicate retries', async ({
	onTestFinished
}) => {
	const { file, encryption, store } = await fixture(onTestFinished);
	const next = new PersonalTasksStoreAdapter(file, encryption);
	const second = { ...create, id: randomUUID(), title: 'x'.repeat(300) };
	await Promise.all([
		store.request(owner, create),
		next.request(owner, second),
		store.request(owner, create)
	]);
	const reply = await next.request(owner, list);
	if (reply.status !== 'ready') throw Error('expected ready');
	expect(reply.tasks.map((t) => t.id).sort()).toEqual([create.id, second.id].sort());
	for (const t of reply.tasks) expect(new Date(t.createdAt).toISOString()).toBe(t.createdAt);
});

test('strict protocol rejects malformed commands before storage', async ({ onTestFinished }) => {
	const { root, store } = await fixture(onTestFinished);
	for (const input of [
		null,
		[],
		{ ...list, version: 2 },
		{ ...list, id: create.id },
		{ ...create, id: 'bad' },
		{ ...create, owner },
		{ ...list, action: 'delete' },
		{ ...list, action: 'complete' },
		...[' ', 'a\nb', 'a\rb', 'a\u2028b', 'x'.repeat(301)].map((title) => ({ ...create, title }))
	])
		expect(await store.request(owner, input)).toEqual(refused);
	expect(await store.request(' ', create)).toEqual(refused);
	expect(await readdir(root)).toEqual([]);
});

test('unavailable encryption and corrupt or oversized snapshots never permit overwrite', async ({
	onTestFinished
}) => {
	const { root, file, encryption, store } = await fixture(onTestFinished);
	encryption.isEncryptionAvailable = () => false;
	expect(await store.request(owner, create)).toEqual(unavailable);
	expect(await readdir(root)).toEqual([]);
	encryption.isEncryptionAvailable = () => true;
	const task = {
		id: create.id,
		title: 'synthetic',
		createdAt: new Date().toISOString(),
		done: false
	};
	for (const tasks of [
		null,
		[task, task],
		...[
			{ createdAt: 'invalid' },
			{ done: 1 },
			{ title: ' ' },
			{ id: 'invalid' },
			{ extra: true }
		].map((change) => [{ ...task, ...change }])
	]) {
		const bytes = encryption.encryptString(JSON.stringify({ version: 1, owner, tasks }));
		await writeFile(file, bytes);
		expect(await store.request(owner, create)).toEqual(unavailable);
		expect(await readFile(file)).toEqual(bytes);
	}
	await writeFile(file, 'broken');
	expect(await store.request(owner, list)).toEqual(unavailable);
	encryption.decryptString.mockClear();
	await writeFile(file, Buffer.alloc(4 * 1024 * 1024 + 1));
	expect(await store.request(owner, create)).toEqual(unavailable);
	expect(encryption.decryptString).not.toHaveBeenCalled();
});

test('failed encryption leaves the last snapshot intact and releases the queue', async ({
	onTestFinished
}) => {
	const { store, file, encryption } = await fixture(onTestFinished);
	const before = await store.request(owner, create);
	const bytes = await readFile(file);
	encryption.encryptString.mockImplementationOnce(() => {
		throw Error('fixture');
	});
	expect(await store.request(owner, { ...create, id: randomUUID() })).toEqual(unavailable);
	expect(await readFile(file)).toEqual(bytes);
	expect(await store.request(owner, list)).toEqual(before);
});

test('capacity rejects new tasks but allows completion and rejects larger stores', async ({
	onTestFinished
}) => {
	const { store, file, encryption } = await fixture(onTestFinished);
	const tasks = Array.from({ length: 1000 }, () => ({
		id: randomUUID(),
		title: 'fixture',
		done: false,
		createdAt: new Date().toISOString()
	}));
	const seed = () =>
		writeFile(file, encryption.encryptString(JSON.stringify({ version: 1, owner, tasks })));
	await seed();
	expect(await store.request(owner, create)).toEqual(refused);
	expect(
		(await store.request(owner, { ...list, action: 'complete', id: tasks[0].id })).status
	).toBe('ready');
	tasks.push({ ...tasks[0], id: randomUUID() });
	await seed();
	expect(await store.request(owner, list)).toEqual(unavailable);
});

test('replay conflict, idempotent writes, UUID casing, NEL titles, keyring and accessor guards', async ({
	onTestFinished
}) => {
	const { root, file, encryption, store } = await fixture(onTestFinished);
	expect(await store.request(owner, { ...create, title: 'a\u0085b' })).toEqual(refused);
	expect(await store.request('', create)).toEqual(refused);
	expect(await store.request('x'.repeat(4097), create)).toEqual(refused);
	const getterCmd = { version: 1, action: 'list' };
	Object.defineProperty(getterCmd, 'extra', { enumerable: true, get: () => 'x' });
	expect(await store.request(owner, getterCmd)).toEqual(refused);
	expect(await store.request(owner, Object.assign(Object.create({ a: 1 }), list))).toEqual(refused);
	expect(await store.request(owner, { ...list, action: 'complete', id: randomUUID() })).toEqual(
		refused
	);
	encryption.getSelectedStorageBackend = () => 'basic_text';
	expect(await store.request(owner, create)).toEqual(unavailable);
	expect(await readdir(root)).toEqual([]);

	encryption.getSelectedStorageBackend = () => 'gnome_libsecret';
	const created = await store.request(owner, create);
	expect(created.status).toBe('ready');
	const writes = encryption.encryptString.mock.calls.length;
	const conflict = await store.request(owner, {
		...create,
		id: create.id.toUpperCase(),
		title: 'Overwrite attempt'
	});
	expect(conflict).toEqual(created);
	expect(encryption.encryptString).toHaveBeenCalledTimes(writes);
	expect(await store.request(owner, { ...list, action: 'reopen', id: create.id })).toEqual(created);
	expect(encryption.encryptString).toHaveBeenCalledTimes(writes);
	const before = await readFile(file);
	expect(await store.request(owner + '2', { ...list, action: 'reopen', id: create.id })).toEqual(
		refused
	);
	expect(await readFile(file)).toEqual(before);
});
