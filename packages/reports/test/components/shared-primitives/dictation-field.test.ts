import { afterEach, expect, test, vi } from 'vitest';
import { browserDictation } from '../../../src/components/shared-primitives/dictation-button/browserDictation';
import { startDictation } from '../../../src/components/shared-primitives/dictation-button/startDictation';
import { writeTranscript } from '../../../src/components/shared-primitives/dictation-button/writeTranscript';
import type { WritingField } from '../../../src/components/shared-primitives/dictation-button/dictation.types';

afterEach(() => vi.unstubAllGlobals());

test('live recognition revises only the dictated selection within the original field limit', () => {
	const field = Object.assign(new EventTarget(), {
		value: 'I old today.',
		maxLength: 17,
		setSelectionRange: vi.fn()
	}) as unknown as WritingField;
	const input = vi.fn();
	field.addEventListener('input', input);

	expect(writeTranscript(field, 'I ', ' today.', 'saw')).toBe('I saw today.');
	expect(writeTranscript(field, 'I ', ' today.', 'will review')).toBe('I will rev today.');
	expect(field.setSelectionRange).toHaveBeenLastCalledWith(10, 10);
	expect(input).toHaveBeenCalledTimes(2);
});

test('email fields dispatch dictated input without trying to move the caret', () => {
	const field = Object.assign(new EventTarget(), {
		value: '',
		maxLength: -1,
		selectionStart: null,
		setSelectionRange: vi.fn(() => {
			throw new DOMException('Selection unsupported', 'InvalidStateError');
		})
	}) as unknown as WritingField;
	const input = vi.fn();
	field.addEventListener('input', input);

	expect(writeTranscript(field, '', '', 'cara@example.invalid')).toBe('cara@example.invalid');
	expect(input).toHaveBeenCalledOnce();
});

test('browser recognition starts with local processing and aborts after disposal', async () => {
	const start = vi.fn();
	const abort = vi.fn();
	const available = vi.fn(async () => 'available');
	class Recognition extends EventTarget {
		static available = available;
		start = start;
		abort = abort;
		processLocally = false;
		constructor() {
			super();
			start.mockImplementation(() => {
				expect(this.processLocally).toBe(true);
				this.dispatchEvent(new Event('start'));
				this.dispatchEvent(
					Object.assign(new Event('result'), {
						results: [[{ transcript: 'Hello' }], [{ transcript: ' world' }]]
					})
				);
			});
		}
	}
	vi.stubGlobal('window', { SpeechRecognition: Recognition });
	vi.stubGlobal('navigator', { language: 'en-US' });
	const events = { started: vi.fn(), result: vi.fn(), ended: vi.fn() };
	const fetch = vi.fn();
	vi.stubGlobal('fetch', fetch);
	const dispose = browserDictation(events);
	await vi.waitFor(() => expect(events.started).toHaveBeenCalledOnce());
	expect(available).toHaveBeenCalledWith({ langs: ['en-US'], processLocally: true });
	expect(events.result).toHaveBeenCalledExactlyOnceWith('Hello world');
	dispose();
	expect(abort).toHaveBeenCalledOnce();
	expect(fetch).not.toHaveBeenCalled();
});

test('a network-only browser stays editable without starting recognition', async () => {
	const start = vi.fn();
	class Recognition extends EventTarget {
		start = start;
	}
	vi.stubGlobal('window', { SpeechRecognition: Recognition });
	vi.stubGlobal('navigator', { language: 'en-US' });
	const events = { started: vi.fn(), result: vi.fn(), ended: vi.fn() };
	browserDictation(events);
	await vi.waitFor(() =>
		expect(events.ended).toHaveBeenCalledWith(expect.stringContaining('unavailable'))
	);
	expect(start).not.toHaveBeenCalled();
});

test('stopping while local capability is checked never activates the microphone later', async () => {
	const start = vi.fn();
	const availability = Promise.withResolvers<string>();
	class Recognition extends EventTarget {
		static available = () => availability.promise;
		processLocally = false;
		start = start;
	}
	vi.stubGlobal('window', { SpeechRecognition: Recognition });
	vi.stubGlobal('navigator', { language: 'en-US' });
	const events = { started: vi.fn(), result: vi.fn(), ended: vi.fn() };
	browserDictation(events)();
	availability.resolve('available');
	await availability.promise;
	await Promise.resolve();
	expect(start).not.toHaveBeenCalled();
});

test('iPhone dictation forwards native text and ignores results after stopping', () => {
	const events = { started: vi.fn(), result: vi.fn(), ended: vi.fn() };
	const stop = vi.fn(async () => {});
	let update: (payload: unknown, error?: unknown) => void = () => {};
	vi.stubGlobal('window', {
		Capacitor: {
			isNativePlatform: () => true,
			nativeCallback: vi.fn((_plugin, _method, _options, listen) => {
				update = listen;
				return Promise.resolve('test-session');
			}),
			nativePromise: stop
		}
	});
	vi.stubGlobal('navigator', { language: 'en-US' });
	const dispose = startDictation(events);
	update({ kind: 'started' });
	update({ kind: 'result', value: 'Draft text' });
	dispose();
	update({ kind: 'result', value: 'Late text' });
	expect(events.started).toHaveBeenCalledOnce();
	expect(events.result).toHaveBeenCalledExactlyOnceWith('Draft text');
	expect(stop).toHaveBeenCalledExactlyOnceWith('HarnessDictation', 'stop', {});
});
