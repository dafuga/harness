import { afterEach, expect, test, vi } from 'vitest';
import { dictatedSelection } from '../../../src/components/shared-primitives/dictation/dictatedSelection';
import { startDictation } from '../../../src/components/shared-primitives/dictation/startDictation';
import type { DictationEvent } from '../../../src/components/shared-primitives/dictation/dictation.types';

afterEach(() => vi.unstubAllGlobals());

function selectedField() {
	const field = {
		isConnected: true,
		value: 'before replace after',
		selectionStart: 7,
		selectionEnd: 14,
		maxLength: 40,
		dispatchEvent: vi.fn(),
		matches: () => false,
		setSelectionRange: vi.fn()
	};
	vi.stubGlobal('InputEvent', Event);
	return { field, insert: dictatedSelection(field as unknown as HTMLInputElement) };
}

test('replaces the same selection for partial and final text, firing a normal input event', () => {
	const { field, insert } = selectedField();
	expect(insert('speech')).toBe(true);
	expect(field.value).toBe('before speech after');
	expect(insert('speech to text')).toBe(true);
	expect(field.value).toBe('before speech to text after');
	expect(field.setSelectionRange).toHaveBeenLastCalledWith(21, 21);
	expect(field.dispatchEvent).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'input' }));
});

test('stops updating when the field is edited or removed', () => {
	const { field, insert } = selectedField();
	insert('first');
	field.value = 'new draft';
	expect(insert('second')).toBe(false);
	expect(field.value).toBe('new draft');
});

test('honors maxlength and existing text', () => {
	const { field, insert } = selectedField();
	field.maxLength = 18;
	expect(insert('a long fragment')).toBe(true);
	expect(field.value).toBe('before a lon after');
	expect(field.value).toHaveLength(18);
});

test('uses the native provider without creating a browser recognizer', () => {
	const browser = vi.fn();
	const start = vi.fn();
	const emit = vi.fn();
	start.mockReturnValue({ stop: vi.fn(), cancel: vi.fn() });
	vi.stubGlobal('window', { SpeechRecognition: browser, harnessDictation: { start } });
	expect(startDictation('en', emit)).toBe(start.mock.results[0].value);
	expect(start).toHaveBeenCalledWith('en', emit);
	expect(browser).not.toHaveBeenCalled();
});

test('aggregates the current browser transcript and reports permission denial', () => {
	const speech = {
		start: vi.fn(),
		stop: vi.fn(),
		abort: vi.fn(),
		onresult: vi.fn(),
		onerror: vi.fn()
	};
	vi.stubGlobal('window', {
		webkitSpeechRecognition: function () {
			return speech;
		}
	});
	const events: DictationEvent[] = [];
	const session = startDictation('en-GB', (event) => events.push(event));
	speech.onresult({ results: [[{ transcript: 'First' }], [{ transcript: ' second ' }]] });
	speech.onerror({ error: 'not-allowed' });
	expect(events).toEqual([
		{ kind: 'text', text: 'First second' },
		{ kind: 'error', message: 'Allow microphone access to dictate.' }
	]);
	session.stop();
	session.cancel();
	expect(speech).toMatchObject({ onresult: null, onerror: null });
	expect(speech.stop).toHaveBeenCalledOnce();
	expect(speech.abort).toHaveBeenCalledOnce();
});

test('unavailable browsers report a clear error without asking for the microphone', () => {
	vi.stubGlobal('window', {});
	expect(() => startDictation('en-GB', vi.fn())).toThrow('Dictation is unavailable');
});
