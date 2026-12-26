import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SpeakButton from '../../../src/components/shared-primitives/SpeakButton.svelte';
import { speechDictationHostKey } from '../../../src/components/shared-primitives/speechMicController';
import {
	appendDictationText,
	startSpeechDictation
} from '../../../src/lib/projects-sessions/speechDictation';
import type {
	SpeechDictationRecorder,
	SpeechFetch
} from '../../../src/lib/projects-sessions/speechDictation.types';

test('appendDictationText joins existing draft and spoken text without auto-sending', () => {
	expect(appendDictationText('', 'Check staging')).toBe('Check staging');
	expect(appendDictationText('Hi Chief', 'check staging')).toBe('Hi Chief check staging');
	expect(appendDictationText('Hi Chief ', 'check staging')).toBe('Hi Chief check staging');
	expect(appendDictationText('Keep this', '   ')).toBe('Keep this');
});

function createMockSpeechFetch(
	posted: Array<{ method: string; fixture: string | null }>
): SpeechFetch {
	return async (_input, init) => {
		const method = init?.method ?? 'GET';
		if (method === 'GET') {
			return Response.json({
				available: true,
				mock: true,
				provider: 'mock',
				remainingSeconds: 300
			});
		}
		const form = init?.body as FormData;
		posted.push({ method, fixture: form.get('fixture') as string | null });
		return Response.json({
			text: 'Vérifie les tâches bloquées.',
			mock: true,
			provider: 'mock',
			usedSeconds: 5,
			remainingSeconds: 295,
			dailyLimitSeconds: 300
		});
	};
}

test('startSpeechDictation records audio, posts to /api/speech, and surfaces mock metadata', async () => {
	let handlers: Parameters<SpeechDictationRecorder['start']>[0] | null = null;
	let time = 10_000;
	const posted: Array<{ method: string; fixture: string | null }> = [];
	const transcripts: Array<{ text: string; mock: boolean }> = [];
	const events: string[] = [];
	const done = new Promise<string | undefined>((resolve) => {
		const session = startSpeechDictation(
			{
				onRecording: () => {
					events.push('recording');
					handlers?.onData(new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }));
					time += 4_200;
					session.stop();
				},
				onTranscribing: () => events.push('transcribing'),
				onTranscript: (text, meta) => transcripts.push({ text, mock: meta.mock }),
				onDone: (error) => resolve(error)
			},
			{
				fixture: 'fr',
				fetchImpl: createMockSpeechFetch(posted),
				now: () => time,
				createRecorder: async () => ({
					start(next) {
						handlers = next;
					},
					stop() {
						handlers?.onStop();
					}
				})
			}
		);
	});

	expect(await done).toBeUndefined();
	expect(events).toEqual(['recording', 'transcribing']);
	expect(posted).toEqual([{ method: 'POST', fixture: 'fr' }]);
	expect(transcripts).toEqual([{ text: 'Vérifie les tâches bloquées.', mock: true }]);
});

test('startSpeechDictation reports microphone permission errors clearly', async () => {
	const error = await new Promise<string | undefined>((resolve) => {
		startSpeechDictation(
			{
				onRecording: () => {},
				onTranscribing: () => {},
				onTranscript: () => {},
				onDone: (message) => resolve(message)
			},
			{
				fetchImpl: async () => Response.json({ available: true, remainingSeconds: 60 }),
				createRecorder: async () => {
					const denied = new Error('denied');
					denied.name = 'NotAllowedError';
					throw denied;
				}
			}
		);
	});
	expect(error).toBe('Allow microphone access to dictate.');
});

test('startSpeechDictation releases browser microphone tracks when MediaRecorder startup throws', async () => {
	const originalNavigator = globalThis.navigator;
	const originalMediaRecorder = globalThis.MediaRecorder;
	let trackStops = 0;
	Object.defineProperty(globalThis, 'navigator', {
		configurable: true,
		value: {
			mediaDevices: {
				getUserMedia: async () => ({
					getTracks: () => [{ stop: () => (trackStops += 1) }]
				})
			}
		}
	});
	class FailingMediaRecorder {
		static isTypeSupported = () => true;
		state = 'inactive';
		start() {
			throw new Error('recorder-start-failed');
		}
		stop() {}
	}
	Object.defineProperty(globalThis, 'MediaRecorder', {
		configurable: true,
		value: FailingMediaRecorder
	});
	try {
		const error = await new Promise<string | undefined>((resolve) => {
			startSpeechDictation(
				{
					onRecording: () => {},
					onTranscribing: () => {},
					onTranscript: () => {},
					onDone: resolve
				},
				{ fetchImpl: async () => Response.json({ available: true, remainingSeconds: 60 }) }
			);
		});
		expect(error).toBe('Could not start dictation. You can keep typing.');
		expect(trackStops).toBeGreaterThanOrEqual(1);
	} finally {
		Object.defineProperty(globalThis, 'navigator', {
			configurable: true,
			value: originalNavigator
		});
		Object.defineProperty(globalThis, 'MediaRecorder', {
			configurable: true,
			value: originalMediaRecorder
		});
	}
});

test('startSpeechDictation surfaces the shared non-owner daily limit message without recording', async () => {
	let recorderCalls = 0;
	const error = await new Promise<string | undefined>((resolve) => {
		startSpeechDictation(
			{
				onRecording: () => {},
				onTranscribing: () => {},
				onTranscript: () => {},
				onDone: resolve
			},
			{
				fetchImpl: async () =>
					Response.json({
						available: true,
						remainingSeconds: 0,
						sharedLimitReached: true
					}),
				createRecorder: async () => {
					recorderCalls += 1;
					return null;
				}
			}
		);
	});
	expect(error).toBe(
		'Shared daily dictation limit reached. Try again tomorrow. No charge was made.'
	);
	expect(recorderCalls).toBe(0);
});

test('startSpeechDictation surfaces shared-limit-reached on POST refusal', async () => {
	let handlers: Parameters<SpeechDictationRecorder['start']>[0] | null = null;
	const error = await new Promise<string | undefined>((resolve) => {
		const session = startSpeechDictation(
			{
				onRecording: () => {
					handlers?.onData(new Blob([new Uint8Array([1, 2])], { type: 'audio/webm' }));
					session.stop();
				},
				onTranscribing: () => {},
				onTranscript: () => {},
				onDone: resolve
			},
			{
				fetchImpl: async (_input, init) => {
					if ((init?.method ?? 'GET') === 'GET') {
						return Response.json({ available: true, remainingSeconds: 30 });
					}
					return Response.json({ error: 'shared-limit-reached' }, { status: 429 });
				},
				createRecorder: async () => ({
					start(next) {
						handlers = next;
					},
					stop() {
						handlers?.onStop();
					}
				})
			}
		);
	});
	expect(error).toBe(
		'Shared daily dictation limit reached. Try again tomorrow. No charge was made.'
	);
});

test('SpeakButton renders an accessible non-submitting mic button', () => {
	const { body } = render(SpeakButton, {
		props: { label: 'Dictate to Chief of Staff', onTranscript: () => {} }
	});
	expect(body).toContain('type="button"');
	expect(body).toContain('aria-label="Dictate to Chief of Staff"');
	expect(body).toContain('title="Dictate to Chief of Staff"');
	expect(body).toContain('aria-pressed="false"');
	expect(body).toContain('data-part="SpeakButton"');
	expect(body).toContain('data-speech-state="idle"');
});

test('SpeakButton forwards disabled state to the button', () => {
	const { body } = render(SpeakButton, {
		props: { label: 'Dictate', disabled: true, onTranscript: () => {} }
	});
	expect(body).toContain('disabled=""');
});

test('SpeakButton renders nothing where the host has no dictation route', () => {
	const { body } = render(SpeakButton, {
		props: { label: 'Dictate answer', onTranscript: () => {} },
		context: new Map([[speechDictationHostKey, false]])
	});
	expect(body).not.toContain('hx-mic-btn');
	expect(body).not.toContain('Dictate answer');
});
