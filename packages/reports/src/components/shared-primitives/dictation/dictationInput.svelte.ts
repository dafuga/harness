// @harness-uid u_oxf7utfg2f
import type { DictationPhase, DictationSession, SpeechField } from './dictation.types';
import { FieldDictationSession } from './fieldDictationSession';

let active: DictationSession | undefined;

export function dictationInput() {
	let phase = $state<DictationPhase>('idle');
	let message = $state('');
	let session: DictationSession | undefined;

	function update(next: DictationPhase, error = '') {
		phase = next;
		message = error;
		if (next === 'idle' && active === session) active = undefined;
	}

	return {
		get phase() {
			return phase;
		},
		get message() {
			return message;
		},
		toggle(field: SpeechField, container: HTMLElement) {
			if (phase !== 'idle') return session?.stop();
			active?.cancel();
			update('starting');
			session = new FieldDictationSession(field, container, update);
			if (phase !== ('idle' as DictationPhase)) active = session;
		},
		cancel() {
			session?.cancel();
		}
	};
}
