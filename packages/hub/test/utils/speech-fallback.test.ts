import { expect, test } from 'vitest';
import {
	canUseBrowserSpeech,
	startPaidSpeechFallback
} from '../../src/lib/networking-security/speechFallback';
import type {
	FallbackRecorder,
	PaidSpeechEvents
} from '../../src/lib/networking-security/speechFallback.types';

function createFakeRecorder(blob: Blob): FallbackRecorder {
	let onData: ((chunk: Blob) => void) | undefined;
	let onStop: (() => void) | undefined;
	return {
		start(handlers) {
			onData = handlers.onData;
			onStop = handlers.onStop;
		},
		stop() {
			onData?.(blob);
			onStop?.();
		}
	};
}

test('canUseBrowserSpeech returns false when browser lacks Web Speech API', () => {
	expect(canUseBrowserSpeech({})).toBe(false);
	expect(canUseBrowserSpeech({ SpeechRecognition: function () {} })).toBe(true);
	expect(canUseBrowserSpeech({ webkitSpeechRecognition: function () {} })).toBe(true);
});

test('startPaidSpeechFallback records, posts to /api/speech, and reports transcript with mock flag', async () => {
	const received: string[] = [];
	const statuses: Array<{ mock: boolean; remainingSeconds: number }> = [];
	let endedWith: string | undefined = 'not-ended';
	let started = false;
	const events: PaidSpeechEvents = {
		started: () => {
			started = true;
		},
		result: (text, meta) => {
			received.push(text);
			statuses.push({ mock: meta.mock, remainingSeconds: meta.remainingSeconds });
		},
		ended: (message) => {
			endedWith = message;
		}
	};
	const recorder = createFakeRecorder(
		new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' })
	);
	const stop = startPaidSpeechFallback(events, {
		fetchImpl: async (_url, init) => {
			if (!init || init.method === 'GET') {
				return Response.json({
					available: true,
					mock: true,
					dailyLimitSeconds: 300,
					usedSeconds: 0,
					remainingSeconds: 300,
					maxClipSeconds: 120
				});
			}
			return Response.json({
				text: 'Fallback transcript in Firefox.',
				durationSeconds: 3,
				usedSeconds: 3,
				remainingSeconds: 297,
				dailyLimitSeconds: 300,
				mock: true
			});
		},
		createRecorder: async () => recorder,
		now: (() => {
			let t = 1000;
			return () => (t += 3000);
		})()
	});

	await new Promise((resolve) => setTimeout(resolve, 10));
	expect(started).toBe(true);
	stop();
	await new Promise((resolve) => setTimeout(resolve, 10));
	expect(received).toEqual(['Fallback transcript in Firefox.']);
	expect(statuses).toEqual([{ mock: true, remainingSeconds: 297 }]);
	expect(endedWith).toBeUndefined();
});

test('startPaidSpeechFallback surfaces daily cap and mic permission errors clearly', async () => {
	const messages: Array<string | undefined> = [];
	startPaidSpeechFallback(
		{
			started: () => {},
			result: () => {},
			ended: (msg) => messages.push(msg)
		},
		{
			fetchImpl: async () =>
				Response.json({
					available: true,
					mock: true,
					dailyLimitSeconds: 300,
					usedSeconds: 300,
					remainingSeconds: 0,
					maxClipSeconds: 120
				}),
			createRecorder: async () => createFakeRecorder(new Blob())
		}
	);
	await new Promise((resolve) => setTimeout(resolve, 10));
	expect(messages[0]).toContain('Daily 5-minute dictation limit reached');

	const denied: Array<string | undefined> = [];
	startPaidSpeechFallback(
		{
			started: () => {},
			result: () => {},
			ended: (msg) => denied.push(msg)
		},
		{
			fetchImpl: async () =>
				Response.json({
					available: true,
					mock: true,
					dailyLimitSeconds: 300,
					usedSeconds: 0,
					remainingSeconds: 300,
					maxClipSeconds: 120
				}),
			createRecorder: async () => {
				const err = new Error('Permission denied');
				err.name = 'NotAllowedError';
				throw err;
			}
		}
	);
	await new Promise((resolve) => setTimeout(resolve, 10));
	expect(denied[0]).toContain('Allow microphone access');
});

test('startPaidSpeechFallback surfaces shared non-owner limit with no-charge copy', async () => {
	const shared: Array<string | undefined> = [];
	startPaidSpeechFallback(
		{
			started: () => {},
			result: () => {},
			ended: (msg) => shared.push(msg)
		},
		{
			fetchImpl: async () =>
				Response.json({
					available: true,
					mock: true,
					dailyLimitSeconds: 300,
					usedSeconds: 0,
					remainingSeconds: 0,
					sharedLimitReached: true,
					maxClipSeconds: 120
				}),
			createRecorder: async () => createFakeRecorder(new Blob())
		}
	);
	await new Promise((resolve) => setTimeout(resolve, 10));
	expect(shared[0]).toContain('Shared daily dictation limit reached');
	expect(shared[0]).toContain('No charge was made');
});
