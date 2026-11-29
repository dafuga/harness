// @harness-uid u_nslobly2cq
import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
	DictationStart,
	SpeechWindow
} from '$reports/components/shared-primitives/dictation/dictation.types';

import type { IosDictationPlugin } from './installIosDictation.types';

export function installIosDictation() {
	if (Capacitor.getPlatform() !== 'ios') return;
	const host: SpeechWindow = window;
	if (!Capacitor.isPluginAvailable('HarnessDictation')) return;
	const plugin = registerPlugin<IosDictationPlugin>('HarnessDictation');
	const start: DictationStart = (language, emit) => {
		const input = { language, session: crypto.randomUUID() };
		let cancelled = false;
		const listener = plugin.addListener('speech', (event) => {
			if (!cancelled && event.session === input.session) emit(event);
		});
		void listener
			.then(() => {
				if (!cancelled) return plugin.start(input);
			})
			.catch(() => {
				if (!cancelled) emit({ kind: 'error', message: 'On-device dictation could not start.' });
			});
		return {
			stop: () => {
				void plugin.stop(input).catch(() => emit({ kind: 'end' }));
			},
			cancel() {
				cancelled = true;
				void listener.then((handle) => handle.remove()).catch(() => undefined);
				void plugin.cancel(input).catch(() => undefined);
			}
		};
	};
	host.harnessDictation = { start };
}
