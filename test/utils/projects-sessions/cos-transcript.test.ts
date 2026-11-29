import { expect, test } from 'vitest';
import { cosTranscript } from '../../../src/utils/projects-sessions/cosTranscript';

const sessionId = '00000000-0000-4000-8000-000000000001';
const uuid = '00000000-0000-4000-8000-000000000002';
const at = '2026-11-29T17:00:00.000Z';
const sample = (type: string, content: unknown, fields = {}) =>
	JSON.stringify({
		sessionId,
		uuid,
		timestamp: at,
		type,
		message: { role: type, content },
		...fields
	});

test('reads the owner message and the assistant’s Markdown while dropping non-text blocks', () => {
	expect(cosTranscript(sample('user', 'Hello\n**Chief of Staff**'), sessionId)).toEqual({
		id: uuid,
		at,
		text: 'Hello\n**Chief of Staff**',
		kind: 'daniel'
	});
	expect(
		cosTranscript(
			sample('assistant', [
				{ type: 'thinking', thinking: 'private reasoning' },
				{ type: 'text', text: '## Status\n- Ready' },
				{ type: 'tool_use', name: 'read', input: { file: 'private' } }
			]),
			sessionId
		)
	).toMatchObject({ kind: 'assistant', text: '## Status\n- Ready' });
});

test('omits tool output, automated local command output, internal prompts and other sessions', () => {
	expect(
		cosTranscript(sample('user', [{ type: 'tool_result', content: 'private' }]), sessionId)
	).toBeUndefined();
	expect(cosTranscript(sample('user', '<local-command-stdout>private'), sessionId)).toBeUndefined();
	expect(cosTranscript(sample('user', 'private', { isMeta: true }), sessionId)).toBeUndefined();
	expect(
		cosTranscript(sample('assistant', 'private', { isSidechain: true }), sessionId)
	).toBeUndefined();
	expect(
		cosTranscript(sample('assistant', 'private', { isCompactSummary: true }), sessionId)
	).toBeUndefined();
	expect(cosTranscript(sample('user', 'private', { sessionId: uuid }), sessionId)).toBeUndefined();
	expect(cosTranscript('{"partial":', sessionId)).toBeUndefined();
});

test('requires a conversation role that matches the JSONL record type', () => {
	const mismatched = sample('assistant', 'Internal text', {
		message: { role: 'user', content: 'Internal text' }
	});
	expect(cosTranscript(mismatched, sessionId)).toBeUndefined();
	expect(cosTranscript(sample('tool', 'Internal text'), sessionId)).toBeUndefined();
});

test('classifies a tick, correlates a Hub send, and redacts token-like strings', () => {
	expect(
		cosTranscript(
			sample('user', 'Tracker digest (automated, not typed by Daniel): hello'),
			sessionId
		)
	).toMatchObject({ kind: 'system' });
	const secret = 'ghp_' + 'x'.repeat(30);
	const text = `<pasted_content id="1">Message from Daniel via Hub (abcde12345-0123abcd): Check ${secret} -- Reply to Daniel in the Hub with: tracker reply abcde12345-0123abcd "<your reply>"</pasted_content>`;
	expect(cosTranscript(sample('user', text), sessionId)).toMatchObject({
		kind: 'daniel',
		messageId: 'abcde12345-0123abcd',
		text: 'Check [redacted]'
	});
});

test('redacts credential-shaped text even when the prompt has invisible formatting characters', () => {
	const token = 's\u200bk-' + 'A'.repeat(30);
	expect(cosTranscript(sample('assistant', `Output ${token}`), sessionId)).toMatchObject({
		text: 'Output [redacted]'
	});
});
