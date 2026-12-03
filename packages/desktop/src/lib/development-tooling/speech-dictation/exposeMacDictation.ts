// @harness-uid u_qjgcgxs7ud
import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import { dictationStart, dictationStop, dictationUpdate } from './dictationChannels';

export function exposeMacDictation(): void {
	if (process.platform !== 'darwin') return;
	contextBridge.exposeInMainWorld(
		'harnessDictation',
		Object.freeze({
			start: (language: string, update: (payload: unknown) => void) => {
				const id = globalThis.crypto.randomUUID();
				const receive = (_event: IpcRendererEvent, token: string, payload: unknown) => {
					if (token === id) update(payload);
				};
				ipcRenderer.on(dictationUpdate, receive);
				ipcRenderer.send(dictationStart, id, language);
				return () => {
					ipcRenderer.removeListener(dictationUpdate, receive);
					ipcRenderer.send(dictationStop, id);
				};
			}
		})
	);
}
