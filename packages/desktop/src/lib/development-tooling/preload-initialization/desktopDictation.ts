// @harness-uid u_adwm3sxohw
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
	DictationEvent,
	DictationStart
} from '$reports/components/shared-primitives/dictation/dictation.types';

export function exposeDesktopDictation() {
	if (process.platform !== 'darwin') return;
	const start: DictationStart = (language, emit) => {
		const id = crypto.randomUUID();
		let cancelled = false;
		const receive = (_: IpcRendererEvent, session: string, event: DictationEvent) => {
			if (session === id && !cancelled) emit(event);
		};
		const unavailable = () => {
			if (!cancelled)
				emit({ kind: 'error', message: 'On-device dictation is unavailable in this build.' });
		};
		ipcRenderer.on('dictation:event', receive);
		void ipcRenderer.invoke('dictation:start', id, language).then((started) => {
			if (!started) unavailable();
		}, unavailable);
		const control = (stop: boolean) => {
			void ipcRenderer.invoke('dictation:control', id, stop).catch(unavailable);
		};
		return {
			stop: () => control(true),
			cancel() {
				cancelled = true;
				ipcRenderer.removeListener('dictation:event', receive);
				control(false);
			}
		};
	};
	contextBridge.exposeInMainWorld('harnessDictation', { start });
}
