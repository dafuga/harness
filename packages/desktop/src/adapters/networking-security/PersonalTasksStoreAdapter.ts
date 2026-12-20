// @harness-uid u_rlximbkuly
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, rename, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { NativeEncryption } from './NativeSessionAdapter.types';
import type {
	Command,
	PersonalSnapshot,
	PersonalTask,
	PersonalTasksReply
} from './PersonalTasksStoreAdapter.types';

const limit = 1000;
const maxBytes = 4 * 1024 * 1024;
const pending = new Map<string, Promise<PersonalTasksReply>>();
function failure(status: 'refused' | 'unavailable'): PersonalTasksReply {
	return { version: 1, status };
}

function validOwner(value: unknown): value is string {
	return typeof value === 'string' && value.length <= 4096 && !!value.trim();
}
function uuid(value: unknown): value is string {
	return typeof value === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value);
}
function title(value: unknown): string | undefined {
	if (typeof value !== 'string' || /[\r\n\u0085\u2028\u2029]/u.test(value)) return;
	const trimmed = value.trim();
	if (trimmed.length && trimmed.length <= 300) return trimmed;
}
function record(value: unknown): value is Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	const proto = Object.getPrototypeOf(value);
	if (proto !== null && proto !== Object.prototype) return false;
	return Reflect.ownKeys(value).every((key) => {
		const field = Object.getOwnPropertyDescriptor(value, key);
		return typeof key === 'string' && field?.enumerable && Object.hasOwn(field, 'value');
	});
}
function exact(data: Record<string, unknown>, ...keys: string[]) {
	return Object.keys(data).length === keys.length && keys.every((key) => Object.hasOwn(data, key));
}
function parse(input: unknown): Command | undefined {
	if (!record(input) || input.version !== 1) return;
	const { action, id } = input;
	if (action === 'list' && exact(input, 'version', 'action')) return { action };
	if (!uuid(id)) return;
	if (action === 'create') return creation(input, id);
	if ((action === 'complete' || action === 'reopen') && exact(input, 'version', 'action', 'id'))
		return { action, id };
}
function creation(input: Record<string, unknown>, id: string): Command | undefined {
	if (!exact(input, 'version', 'action', 'id', 'title')) return;
	const text = title(input.title);
	if (text) return { action: 'create', id, title: text };
}
function validTask(task: unknown): task is PersonalTask {
	return (
		record(task) &&
		exact(task, 'id', 'title', 'createdAt', 'done') &&
		uuid(task.id) &&
		typeof task.done === 'boolean' &&
		typeof task.title === 'string' &&
		title(task.title) === task.title &&
		typeof task.createdAt === 'string' &&
		Number.isFinite(Date.parse(task.createdAt)) &&
		new Date(task.createdAt).toISOString() === task.createdAt
	);
}
function validSnapshot(data: unknown): data is PersonalSnapshot {
	if (
		!record(data) ||
		!exact(data, 'version', 'owner', 'tasks') ||
		data.version !== 1 ||
		!validOwner(data.owner)
	)
		return false;
	const { tasks } = data;
	return (
		Array.isArray(tasks) &&
		tasks.length <= limit &&
		tasks.every(validTask) &&
		new Set(tasks.map((task) => task.id.toLowerCase())).size === tasks.length
	);
}

export class PersonalTasksStoreAdapter {
	constructor(
		private readonly file: string,
		private readonly encryption: NativeEncryption
	) {
		this.file = resolve(file);
	}
	async request(owner: string, input: unknown): Promise<PersonalTasksReply> {
		let command;
		try {
			command = parse(input);
		} catch {
			return failure('refused');
		}
		if (!validOwner(owner) || !command) return failure('refused');
		const previous = pending.get(this.file);
		const current = (async () => {
			try {
				await previous;
				return await this.apply(owner, command);
			} catch {
				return failure('unavailable');
			}
		})();
		pending.set(this.file, current);
		try {
			return await current;
		} finally {
			if (pending.get(this.file) === current) pending.delete(this.file);
		}
	}
	private available(): boolean {
		if (!this.encryption.isEncryptionAvailable()) return false;
		if (process.platform !== 'linux') return true;
		return ['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6'].includes(
			this.encryption.getSelectedStorageBackend?.() ?? ''
		);
	}
	private async apply(owner: string, command: Command): Promise<PersonalTasksReply> {
		if (!this.available()) return failure('unavailable');
		const data = await this.read(owner);
		if (!data) return failure('unavailable');
		if (data.owner !== owner) return failure('refused');
		return this.respond(data, command);
	}
	private async respond(data: PersonalSnapshot, command: Command): Promise<PersonalTasksReply> {
		const { tasks } = data;
		const ready = { version: 1, status: 'ready', tasks } as const;
		if (command.action === 'list') return ready;
		const task = tasks.find((t) => t.id.toLowerCase() === command.id.toLowerCase());
		if (command.action === 'create') {
			if (task) return ready;
			if (tasks.length >= limit) return failure('refused');
			tasks.push({
				id: command.id,
				title: command.title,
				done: false,
				createdAt: new Date().toISOString()
			});
		} else {
			if (!task) return failure('refused');
			const done = command.action === 'complete';
			if (task.done === done) return ready;
			task.done = done;
		}
		return (await this.save(data)) ? ready : failure('unavailable');
	}
	private async read(owner: string): Promise<PersonalSnapshot | undefined> {
		let handle;
		try {
			handle = await open(
				this.file,
				constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
			);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'ENOENT')
				return { version: 1, owner, tasks: [] };
			throw error;
		}
		try {
			const info = await handle.stat();
			if (!info.isFile() || !info.size || info.size > maxBytes) return;
			const bytes = Buffer.alloc(info.size + 1);
			const { bytesRead } = await handle.read(bytes);
			if (bytesRead !== info.size) return;
			const text = this.encryption.decryptString(bytes.subarray(0, bytesRead));
			if (typeof text !== 'string' || text.length > maxBytes) return;
			const data: unknown = JSON.parse(text);
			if (validSnapshot(data)) return data;
		} finally {
			await handle.close();
		}
	}
	private async save(data: PersonalSnapshot): Promise<boolean> {
		const bytes = this.encryption.encryptString(JSON.stringify(data));
		if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > maxBytes) return false;
		await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
		const tmp = this.file + '.' + randomUUID() + '.tmp';
		const handle = await open(tmp, 'wx', 0o600);
		try {
			try {
				await handle.writeFile(bytes);
			} finally {
				await handle.close();
			}
			await rename(tmp, this.file);
			return true;
		} catch (error) {
			await unlink(tmp).catch(() => {});
			throw error;
		}
	}
}
