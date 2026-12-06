// @harness-uid u_biazkgxq5f
import type { DictationEvents, DictationStop, NativeSpeechWindow } from './dictation.types';
import { browserDictation } from './browserDictation';

export function startDictation(events: DictationEvents): DictationStop {
	const host = window as NativeSpeechWindow;
	const mac = host.harnessDictation;
	const phone = host.Capacitor;
	const lang = navigator.language;
	const update = (payload: unknown) => applyUpdate(events, payload);
	if (mac) return mac.start(lang, update);
	if (!phone?.isNativePlatform?.()) return browserDictation(events);

	const plugin = 'HarnessDictation';
	const failed = () => events.ended('Apple dictation is unavailable in this build.');
	let stopped = false;
	try {
		void Promise.resolve(
			phone.nativeCallback(plugin, 'start', { lang }, (data, error) => {
				if (stopped) return;
				if (error) failed();
				else update(data);
			})
		).catch(() => {
			if (!stopped) failed();
		});
	} catch {
		failed();
	}
	return () => {
		stopped = true;
		void phone.nativePromise?.(plugin, 'stop', {}).catch(() => {});
	};
}

function applyUpdate(events: DictationEvents, payload: unknown) {
	if (!payload || typeof payload !== 'object' || !('kind' in payload)) return;
	const value = 'value' in payload && typeof payload.value === 'string' ? payload.value : '';
	if (payload.kind === 'started') events.started();
	if (payload.kind === 'result' && value) events.result(value);
	if (payload.kind === 'ended') events.ended(value);
}
