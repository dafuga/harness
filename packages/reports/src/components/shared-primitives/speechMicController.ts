// @harness-uid u_3a6nqkomco
import { getContext, setContext } from 'svelte';
import { startSpeechDictation } from '../../lib/projects-sessions/speechDictation';
import type {
	SpeechDictationEvents,
	SpeechDictationOptions,
	SpeechDictationSession,
	SpeechMicController,
	SpeechMicControllerCallbacks,
	SpeechMicPhase
} from '../../lib/projects-sessions/speechDictation.types';

function statusText(base: 'Listening' | 'Transcribing', mock: boolean): string {
	return mock ? `${base} (MOCK)…` : `${base}…`;
}

function createSessionEvents(
	callbacks: SpeechMicControllerCallbacks,
	state: {
		isMock: () => boolean;
		setMock: (next: boolean) => void;
		setPhase: (next: SpeechMicPhase) => void;
		clearSession: () => void;
	}
): SpeechDictationEvents {
	return {
		onRecording: () => {
			state.setPhase('recording');
			callbacks.onStatus?.(statusText('Listening', state.isMock()));
		},
		onTranscribing: () => {
			state.setPhase('transcribing');
			callbacks.onStatus?.(statusText('Transcribing', state.isMock()));
		},
		onTranscript: (text, meta) => {
			if (meta.mock) state.setMock(true);
			callbacks.onTranscript(text, meta);
		},
		onDone: (error) => {
			state.clearSession();
			state.setPhase('idle');
			callbacks.onStatus?.(error ?? '');
		}
	};
}

/** Coordinates SpeechMicButton transitions so starts cannot overlap and unmount cancels without uploading. */
export function createSpeechMicController(
	callbacks: SpeechMicControllerCallbacks,
	getOptions: () => SpeechDictationOptions = () => ({})
): SpeechMicController {
	let phase: SpeechMicPhase = 'idle';
	let mock = false;
	let activeSession: SpeechDictationSession | null = null;
	const setPhase = (next: SpeechMicPhase) => {
		if (phase === next) return;
		phase = next;
		callbacks.onPhase(next);
	};
	const setMock = (next: boolean) => {
		mock = next;
		callbacks.onMock(next);
	};
	const events = createSessionEvents(callbacks, {
		isMock: () => mock,
		setMock,
		setPhase,
		clearSession: () => {
			activeSession = null;
		}
	});

	return {
		getPhase: () => phase,
		setMock,
		destroy() {
			const session = activeSession;
			activeSession = null;
			session?.cancel();
			phase = 'idle';
		},
		toggle(disabled = false) {
			if (disabled || phase === 'starting' || phase === 'transcribing') return;
			if (phase === 'recording') {
				setPhase('transcribing');
				callbacks.onStatus?.(statusText('Transcribing', mock));
				activeSession?.stop();
				return;
			}
			if (activeSession) return;
			setPhase('starting');
			callbacks.onStatus?.(statusText('Listening', mock));
			activeSession = startSpeechDictation(events, getOptions());
		}
	};
}

export const speechDictationHostKey = Symbol('speech-dictation-host');

/** A host without a same-origin /api/speech route turns the dictation mic and its status probe off. */
export function provideSpeechDictation(available: boolean): void {
	setContext<boolean>(speechDictationHostKey, available);
}

/** Dictation is on unless an enclosing host declared it unavailable. */
export function speechDictationAvailable(): boolean {
	return getContext<boolean | undefined>(speechDictationHostKey) ?? true;
}
