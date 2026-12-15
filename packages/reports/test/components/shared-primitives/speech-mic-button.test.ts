import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SpeechMicButton from '../../../src/components/shared-primitives/SpeechMicButton.svelte';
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
		const stop = startSpeechDictation(
			{
				onRecording: () => {
					events.push('recording');
					handlers?.onData(new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }));
					time += 4_200;
					stop();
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

test('SpeechMicButton renders an accessible non-submitting mic button', () => {
	const { body } = render(SpeechMicButton, {
		props: { label: 'Dictate to Chief of Staff', onTranscript: () => {} }
	});
	expect(body).toContain('type="button"');
	expect(body).toContain('aria-label="Dictate to Chief of Staff"');
	expect(body).toContain('aria-pressed="false"');
	expect(body).toContain('data-speech-state="idle"');
});
