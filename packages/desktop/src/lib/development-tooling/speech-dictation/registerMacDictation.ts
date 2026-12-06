// @harness-uid u_wvjpwyhdcj
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { ipcMain } from 'electron';
import type { BrowserWindow, IpcMainEvent } from 'electron';
import { trustedSender } from '../desktop-initialization/initialize-desktop/trustedSender';
import {
	dictationBinary,
	dictationStart,
	dictationStop,
	dictationUpdate
} from './dictationChannels';

export function registerMacDictation(currentWindow: () => BrowserWindow | undefined): void {
	if (process.platform !== 'darwin') return;
	let active: { id: string; stop: () => void } | undefined;

	ipcMain.on(dictationStart, (event, id: unknown, language: unknown) => {
		const window = currentWindow();
		if (!window || !trustedSender(event, window)) return;
		if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return;
		if (
			!window.isFocused() ||
			typeof language !== 'string' ||
			!/^[a-z][a-z0-9-]{0,79}$/i.test(language)
		) {
			event.reply(dictationUpdate, id, {
				kind: 'ended',
				value: 'Could not start Apple dictation.'
			});
			return;
		}
		active?.stop();
		active = { id, stop: startSpeech(event, id, language) };
	});

	ipcMain.on(dictationStop, (event, id: unknown) => {
		const window = currentWindow();
		if (window && trustedSender(event, window) && active && active.id === id) {
			active.stop();
			active = undefined;
		}
	});
}

function startSpeech(event: IpcMainEvent, id: string, language: string): () => void {
	const contents = event.sender;
	const frame = event.senderFrame;
	const root = join(dirname(process.resourcesPath), '..');
	const child = spawn(join(root, dictationBinary), [language], {
		stdio: ['pipe', 'pipe', 'ignore']
	});
	const updates = createInterface({ input: child.stdout });
	let done = false;
	const send = (kind: string, value = '') => {
		if (!contents.isDestroyed() && frame && !frame.detached)
			frame.send(dictationUpdate, id, { kind, value });
	};

	function stop() {
		if (done) return;
		done = true;
		contents.removeListener('did-start-navigation', stop);
		contents.removeListener('render-process-gone', stop);
		contents.removeListener('destroyed', stop);
		updates.close();
		child.stdin.destroy();
		child.kill();
	}
	function end(message: string) {
		if (done) return;
		send('ended', message);
		stop();
	}

	child.stdin.on('error', () => {});
	child.once('error', () => end('Apple dictation is unavailable in this build.'));
	child.once('close', () => end('Dictation ended. You can keep typing.'));
	contents.once('did-start-navigation', stop);
	contents.once('render-process-gone', stop);
	contents.once('destroyed', stop);
	updates.on('line', (line) => {
		if (done) return;
		const update = parseUpdate(line);
		if (!update) return;
		if (update.kind === 'ended') end(update.value);
		else send(update.kind, update.value);
	});
	return stop;
}

function parseUpdate(line: string): { kind: string; value: string } | undefined {
	try {
		const { kind, value } = JSON.parse(line);
		if (['started', 'result', 'ended'].includes(kind) && typeof value === 'string')
			return { kind, value };
	} catch {
		// An incomplete line when the process exits cannot update the page.
	}
}
