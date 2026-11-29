// @harness-uid u_ywokj43p3c
import type {
	DictationEvent,
	DictationPhase,
	DictationSession,
	SpeechField
} from './dictation.types';
import { startDictation } from './startDictation';
import { dictatedSelection, isSpeechInputEvent } from './dictatedSelection';

export class FieldDictationSession implements DictationSession {
	private phase: DictationPhase = 'starting';
	private provider?: DictationSession;
	private timeout: number;
	private readonly insert: ReturnType<typeof dictatedSelection>;

	constructor(
		private readonly field: SpeechField,
		private readonly container: HTMLElement,
		private readonly update: (phase: DictationPhase, message?: string) => void
	) {
		this.insert = dictatedSelection(field);
		this.timeout = window.setTimeout(
			() => this.finish('Dictation did not start. Try again.'),
			30_000
		);
		field.addEventListener('input', this.manualEdit);
		container.addEventListener('focusout', this.leaveField);
		try {
			this.provider = startDictation(
				navigator.language || document.documentElement.lang,
				this.receive
			);
			// A provider can finish synchronously before returning its session.
			if (this.phase === 'idle') this.provider.cancel();
		} catch (error) {
			this.finish(error instanceof Error ? error.message : 'Could not start dictation.');
		}
	}

	stop() {
		if (this.phase === 'starting') return this.finish();
		if (this.phase !== 'listening') return;
		this.beginFinishing();
		try {
			this.provider?.stop();
		} catch {
			this.finish('Dictation stopped. Try again.');
		}
	}

	cancel() {
		this.finish();
	}

	private advance(next: DictationPhase, message = '') {
		this.phase = next;
		window.clearTimeout(this.timeout);
		this.update(next, message);
	}

	private finish(message = '') {
		if (this.phase === 'idle') return;
		this.advance('idle', message);
		this.field.removeEventListener('input', this.manualEdit);
		this.container.removeEventListener('focusout', this.leaveField);
		this.provider?.cancel();
	}

	private readonly manualEdit = (event: Event) => {
		if (!isSpeechInputEvent(event)) this.finish();
	};

	private readonly leaveField = (event: FocusEvent) => {
		const next = event.relatedTarget;
		if (next instanceof Node && !this.container.contains(next)) this.finish();
	};

	private readonly receive = (event: DictationEvent) => {
		if (this.phase === 'idle') return;
		if (event.kind === 'error') return this.finish(event.message);
		if (event.kind === 'end') return this.finish();
		if (event.kind === 'listening' && this.phase === 'starting') {
			this.advance('listening', event.message);
			this.timeout = window.setTimeout(() => this.stop(), 60_000);
		}
		if (event.kind === 'text' && !this.insert(event.text)) this.finish();
	};

	private beginFinishing() {
		this.advance('finishing');
		this.timeout = window.setTimeout(() => this.finish(), 3_000);
	}
}
