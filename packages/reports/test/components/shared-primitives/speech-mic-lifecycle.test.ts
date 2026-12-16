import { expect, test } from 'vitest';
import { createSpeechMicController } from '../../../src/components/shared-primitives/speechMicController';
import { startSpeechDictation } from '../../../src/lib/projects-sessions/speechDictation';
import type {
	SpeechDictationRecorder,
	SpeechFetch,
	SpeechMicPhase
} from '../../../src/lib/projects-sessions/speechDictation.types';

function createMockFetch(posted: Array<{ method: string; fixture: string | null }>): SpeechFetch {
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

function createDeferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});
	return { promise, resolve };
}

const waitTick = () => new Promise((resolve) => setTimeout(resolve, 10));

test('startSpeechDictation cancel stops recording without uploading or firing late callbacks', async () => {
	let handlers: Parameters<SpeechDictationRecorder['start']>[0] | null = null;
	let stopCalls = 0;
	const posted: Array<{ method: string; fixture: string | null }> = [];
	const lateEvents: string[] = [];
	const recordingStarted = createDeferred<void>();

	const session = startSpeechDictation(
		{
			onRecording: () => {
				handlers?.onData(new Blob([new Uint8Array([4, 5])], { type: 'audio/webm' }));
				recordingStarted.resolve();
			},
			onTranscribing: () => lateEvents.push('transcribing'),
			onTranscript: () => lateEvents.push('transcript'),
			onDone: () => lateEvents.push('done')
		},
		{
			fetchImpl: createMockFetch(posted),
			createRecorder: async () => ({
				start: (next) => (handlers = next),
				stop: () => {
					stopCalls += 1;
					handlers?.onStop();
				}
			})
		}
	);

	await recordingStarted.promise;
	session.cancel();
	await Promise.resolve();
	expect(stopCalls).toBe(1);
	expect(posted).toEqual([]);
	expect(lateEvents).toEqual([]);
});

test('createSpeechMicController blocks overlapping starts while status or permission is pending', async () => {
	const permissionGate = createDeferred<SpeechDictationRecorder>();
	const phases: SpeechMicPhase[] = [];
	const posted: Array<{ method: string; fixture: string | null }> = [];
	const transcripts: string[] = [];
	let recorderCount = 0;
	let activeRecorders = 0;
	const state: { handlers: Parameters<SpeechDictationRecorder['start']>[0] | null } = {
		handlers: null
	};
	const finished = createDeferred<void>();

	const controller = createSpeechMicController(
		{
			onPhase: (next) => {
				phases.push(next);
				if (next === 'idle' && transcripts.length > 0) finished.resolve();
			},
			onMock: () => {},
			onTranscript: (text) => transcripts.push(text)
		},
		() => ({
			fixture: 'fr',
			fetchImpl: createMockFetch(posted),
			createRecorder: async () => ((recorderCount += 1), permissionGate.promise)
		})
	);

	controller.toggle();
	expect(controller.getPhase()).toBe('starting');
	controller.toggle();
	controller.toggle();
	permissionGate.resolve({
		start: (next) => ((activeRecorders += 1), (state.handlers = next)),
		stop: () => ((activeRecorders -= 1), state.handlers?.onStop())
	});
	await waitTick();
	expect(recorderCount).toBe(1);
	expect(activeRecorders).toBe(1);
	state.handlers?.onData(new Blob([new Uint8Array([9, 8])], { type: 'audio/webm' }));
	controller.toggle();
	controller.toggle();
	await finished.promise;

	expect(activeRecorders).toBe(0);
	expect(posted).toEqual([{ method: 'POST', fixture: 'fr' }]);
	expect(phases).toEqual(['starting', 'recording', 'transcribing', 'idle']);
});

test('createSpeechMicController destroy cancels active recording without uploading', async () => {
	const posted: Array<{ method: string; fixture: string | null }> = [];
	const transcripts: string[] = [];
	const statuses: string[] = [];
	let stopCalls = 0;
	const state: { handlers: Parameters<SpeechDictationRecorder['start']>[0] | null } = {
		handlers: null
	};
	const recordingReady = createDeferred<void>();

	const controller = createSpeechMicController(
		{
			onPhase: (next) => next === 'recording' && recordingReady.resolve(),
			onMock: () => {},
			onTranscript: (text) => transcripts.push(text),
			onStatus: (msg) => statuses.push(msg)
		},
		() => ({
			fetchImpl: createMockFetch(posted),
			createRecorder: async () => ({
				start: (next) => (state.handlers = next),
				stop: () => ((stopCalls += 1), state.handlers?.onStop())
			})
		})
	);

	controller.toggle();
	await recordingReady.promise;
	state.handlers?.onData(new Blob([new Uint8Array([1, 2])], { type: 'audio/webm' }));
	const beforeDestroy = statuses.length;
	controller.destroy();
	await waitTick();

	expect(stopCalls).toBe(1);
	expect(posted).toEqual([]);
	expect(transcripts).toEqual([]);
	expect(statuses.length).toBe(beforeDestroy);
});

test('createSpeechMicController destroy cancels pending permission and releases recorder', async () => {
	const posted: Array<{ method: string; fixture: string | null }> = [];
	const pendingGate = createDeferred<SpeechDictationRecorder>();
	const recorderRequested = createDeferred<void>();
	let pendingStarts = 0;
	let pendingStops = 0;

	const controller = createSpeechMicController(
		{ onPhase: () => {}, onMock: () => {}, onTranscript: () => {} },
		() => ({
			fetchImpl: createMockFetch(posted),
			createRecorder: async () => (recorderRequested.resolve(), pendingGate.promise)
		})
	);

	controller.toggle();
	await recorderRequested.promise;
	controller.destroy();
	pendingGate.resolve({
		start: () => (pendingStarts += 1),
		stop: () => (pendingStops += 1)
	});
	await waitTick();
	expect(pendingStarts).toBe(0);
	expect(pendingStops).toBe(1);
	expect(posted).toEqual([]);
});
