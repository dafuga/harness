// @harness-uid u_ril3sjm5nl
import { setTimeout as delay } from 'node:timers/promises';
import {
	hygieneDirectory,
	readResource,
	isClosing
} from '../../../src/commands/projects-sessions/tracker-hygiene-command/hygieneLedger';
import { resolve } from 'node:path';
import { existsSync, readSync, fstatSync } from 'node:fs';
/**
 * TEST ONLY. The guards of the native acceptance run that hold without a simulator: where it may
 * talk to, and what it may never print or write.
 */

/** The launch argument by which a Debug product, and only a Debug product, accepts a local relay. */
export const loopbackArgument = '-HarnessRemoteLoopback';

/** Plain http on this machine, by number and with a port: the only address the run talks to. */
export function localOrigin(origin: string): boolean {
	return /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(origin);
}

/** Text without the named secrets. A pairing code is also hidden without its separators. */
export function redacted(text: string, secrets: string[]): string {
	const forms = secrets
		.flatMap((secret) => [secret, secret.replace(/[^A-Za-z0-9]/g, '')])
		.filter((form) => form.length >= 4);
	return forms.reduce((value, form) => value.split(form).join('[hidden]'), text);
}

export const privatePreview = 'https://proof-0zrebk.dafuga-harness.pages.dev';

export function managedPreview(
	node: string,
	resource: string,
	udid: string,
	devices: { udid: string; name: string; state: string }[]
) {
	return (
		node === 'daniel-primary-mbp' &&
		/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(resource) &&
		devices.some(
			(device) =>
				device.udid === udid &&
				device.name === 'Harness run ' + resource &&
				device.state === 'Booted'
		)
	);
}

/** Self-contained for the managed tab's isolated world. Only a boolean comes back. */
export async function previewApproval(input: {
	handoffId: string;
	userCode: string;
	expiresAt: string;
}): Promise<boolean> {
	const origin = 'https://proof-0zrebk.dafuga-harness.pages.dev';
	const { handoffId, userCode, expiresAt } = input;
	function fresh() {
		const remaining = Date.parse(expiresAt) - Date.now();
		return typeof expiresAt === 'string' && remaining > 0 && remaining <= 300000;
	}
	function approved(reply: { approved: boolean; resource: string } | null) {
		return reply?.approved === true && reply.resource === 'projects';
	}
	function valid() {
		return (
			typeof handoffId === 'string' &&
			typeof userCode === 'string' &&
			/^[A-Za-z0-9_-]{43}$/.test(handoffId) &&
			/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(userCode)
		);
	}
	if (location.origin !== origin || !valid() || !fresh()) return false;
	const signal = AbortSignal.timeout(10000);
	async function call(path: string, body?: object) {
		const response = await fetch(origin + path, {
			method: body ? 'POST' : 'GET',
			body: body ? JSON.stringify(body) : undefined,
			credentials: 'same-origin',
			cache: 'no-store',
			redirect: 'error',
			signal,
			headers: { Accept: 'application/json', 'Content-Type': 'application/json' }
		});
		if (
			response.status !== 200 ||
			!response.headers.get('content-type')?.startsWith('application/json')
		)
			return null;
		return body ? response.json() : true;
	}
	// Quota is owner-only. Never read its content or any session material.
	if (!(await call('/api/quota'))) return false;
	const pending = await call('/api/auth/native/poll', { handoffId });
	if (pending?.status !== 'pending' || pending.resource !== 'projects' || !fresh()) return false;
	const result = await call('/api/auth/native/approve', { handoffId, userCode });
	return approved(result);
}

/** Only the managed target allocated for this attempt. No browser-wide discovery. */
async function withTarget(
	target: string,
	use: (
		message: (method: string, params: object) => Promise<Record<string, unknown>>
	) => Promise<boolean>
) {
	if (!/^[a-f0-9]{32}$/i.test(target)) return false;
	const socket = new WebSocket('ws://127.0.0.1:9333/devtools/page/' + target);
	const timeout = AbortSignal.timeout(20000);
	let id = 0;
	function message(method: string, params: object) {
		return new Promise<Record<string, unknown>>((resolve, reject) => {
			const refuse = () => reject(new Error('Preview tab unavailable'));
			if (timeout.aborted || socket.readyState > WebSocket.OPEN) return refuse();
			timeout.addEventListener('abort', refuse, { once: true });
			socket.onerror = socket.onclose = refuse;
			socket.onmessage = (event) => {
				const reply = JSON.parse(String(event.data));
				if (reply.id !== id) return;
				timeout.removeEventListener('abort', refuse);
				if (reply.error) refuse();
				else resolve(reply.result);
			};
			const send = () => socket.send(JSON.stringify({ id: ++id, method, params }));
			if (socket.readyState === WebSocket.OPEN) send();
			else socket.onopen = send;
		});
	}
	try {
		return await use(message);
	} finally {
		socket.close();
	}
}

export function preparePreview(target: string, resource: string) {
	return withTarget(target, async (message) => {
		const frame = async () => {
			const tree = await message('Page.getFrameTree', {});
			const {
				id,
				url,
				urlFragment = ''
			} = (tree.frameTree as { frame: { id: string; url: string; urlFragment?: string } }).frame;
			return { id, url: url + urlFragment };
		};
		const blank = await frame();
		const marker = 'about:blank#harness-' + resource;
		if (!blank.id || blank.url !== marker) return false;
		const navigation = await message('Page.navigate', { url: privatePreview, frameId: blank.id });
		if (navigation.errorText || navigation.isDownload || navigation.frameId !== blank.id)
			return false;
		for (let i = 0; i < 50; i++) {
			const current = await frame();
			if (current.id !== blank.id) return false;
			if (current.url !== marker) return new URL(current.url).origin === privatePreview;
			await delay(100);
		}
		return false;
	});
}

export function approveInPreview(target: string, request: Parameters<typeof previewApproval>[0]) {
	return withTarget(target, async (message) => {
		const tree = await message('Page.getFrameTree', {});
		const { frame } = tree.frameTree as { frame: { id: string; url: string } };
		if (new URL(frame.url).origin !== privatePreview) return false;
		const { executionContextId } = await message('Page.createIsolatedWorld', {
			frameId: frame.id,
			worldName: 'HarnessPreview'
		});
		if (typeof executionContextId !== 'number') return false;
		const result = await message('Runtime.callFunctionOn', {
			executionContextId,
			functionDeclaration: previewApproval.toString(),
			arguments: [{ value: request }],
			awaitPromise: true,
			returnByValue: true
		});
		return !result.exceptionDetails && (result.result as { value: unknown }).value === true;
	});
}

export async function packet(fd: number) {
	const info = fstatSync(fd);
	if (!info.isFIFO() || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0)
		throw new Error('Expected a private pipe.');
	const buffer = Buffer.alloc(1024);
	for (let i = 0; i < 300; i++) {
		await delay(100);
		try {
			const size = readSync(fd, buffer, 0, buffer.length, null);
			if (size > 0) {
				if (fstatSync(fd).nlink !== 0) throw new Error('Pipe still linked.');
				return JSON.parse(buffer.toString('utf8', 0, size));
			}
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'EAGAIN') throw error;
		}
	}
	throw new Error('Simulator timeout.');
}

export function activeReceipt(resource: string) {
	if (
		typeof resource !== 'string' ||
		!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(resource)
	)
		throw new Error('Invalid managed resource.');
	const root = hygieneDirectory();
	const entry = resolve(root, resource);
	const receipt = readResource(entry);
	if (
		isClosing(root) ||
		isClosing(entry) ||
		!existsSync(resolve(entry, 'ready')) ||
		existsSync(resolve(entry, 'closed'))
	)
		throw new Error('Inactive managed resource.');
	return receipt;
}
