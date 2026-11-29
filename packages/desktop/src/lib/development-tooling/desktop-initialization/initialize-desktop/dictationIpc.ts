// @harness-uid u_equcv3yg5c
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { app, ipcMain, type BrowserWindow } from 'electron';
import type { DictationEvent } from '$reports/components/shared-primitives/dictation/dictation.types';
import { trustedSender } from './trustedSender';

function helperPath() {
	if (!app.isPackaged) return '';
	return join(process.resourcesPath, '../Helpers/HarnessDictation');
}

function validRequest(id: unknown, language: unknown): id is string {
	return (
		typeof id === 'string' &&
		/^[a-f0-9-]{36}$/.test(id) &&
		typeof language === 'string' &&
		/^[A-Za-z0-9-]{1,35}$/.test(language)
	);
}

function relayDictationMessages(
	child: ChildProcessWithoutNullStreams,
	emit: (speech: DictationEvent) => void,
	unload: () => void
) {
	child.stdin.on('error', () => undefined);
	child.stderr.resume();
	const lines = createInterface({ input: child.stdout });
	lines.on('line', (line) => {
		try {
			emit(JSON.parse(line) as DictationEvent);
		} catch {
			emit({ kind: 'error', message: 'On-device dictation disconnected.' });
			unload();
		}
	});
	child.on('error', () => emit({ kind: 'error', message: 'Could not start on-device dictation.' }));
	child.on('close', () => lines.close());
}

export function dictationIpc(currentWindow: () => BrowserWindow | undefined) {
	let active: { id: string; child: ChildProcessWithoutNullStreams } | undefined;
	const cancel = () => {
		const previous = active;
		active = undefined;
		previous?.child.kill();
	};

	ipcMain.handle('dictation:start', (event, id: unknown, language: unknown) => {
		const window = currentWindow();
		if (!window || !trustedSender(event, window) || !validRequest(id, language)) return false;
		const helper = helperPath();
		if (!helper || !existsSync(helper)) return false;
		cancel();
		const child = spawn(helper, [language as string]);
		active = { id, child };
		const port = event.sender;
		const emit = (speech: DictationEvent) => {
			if (active?.child === child && !port.isDestroyed()) port.send('dictation:event', id, speech);
		};
		const unload = () => {
			if (active?.child === child) cancel();
		};
		relayDictationMessages(child, emit, unload);
		child.on('close', () => {
			emit({ kind: 'end' });
			if (active?.child === child) active = undefined;
			port.removeListener('destroyed', unload);
			port.removeListener('render-process-gone', unload);
			window.removeListener('closed', unload);
		});
		port.once('destroyed', unload);
		port.once('render-process-gone', unload);
		window.once('closed', unload);
		return true;
	});

	ipcMain.handle('dictation:control', (event, id: unknown, stop: unknown) => {
		const window = currentWindow();
		if (!window || !trustedSender(event, window) || !active || active.id !== id) return;
		if (stop === true) active.child.stdin.write('stop\n');
		else cancel();
	});
}
