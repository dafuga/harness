import { describe, expect, it } from 'vitest';
import { redactInboundWatchSummary } from '../../../src/utils/projects-sessions/redactInboundWatchSummary';

describe('redactInboundWatchSummary', () => {
	it('strips API keys, bearer/OAuth/JWT tokens, signed URL params, OTPs, and private keys', () => {
		const raw = [
			'Here is your key sk-ant-api03-1234567890abcdefghijklmnop and ghp_AbCdEfGhIjKlMnOpQrStUvWxYz1234567890.',
			'Use Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
			'Google token ya29.a0AfH6SMBx1234567890abcdef and link https://example.com/dl?token=secret123&sig=abc999&safe=1',
			'Your verification code is 482910 and OTP: 993821.',
			'-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcw\n-----END PRIVATE KEY-----'
		].join(' ');
		const result = redactInboundWatchSummary({
			channel: 'gmail',
			account: 'daniel@example.com',
			sender: 'support@anthropic.com',
			receivedAt: Date.UTC(2026, 11, 6, 12, 0, 0),
			subject: 'Re: CVP Defense Access',
			body: raw
		});
		expect(result.redactedCount).toBeGreaterThanOrEqual(6);
		expect(result.summary).not.toContain('sk-ant-');
		expect(result.summary).not.toContain('ghp_');
		expect(result.summary).not.toContain('eyJhbGci');
		expect(result.summary).not.toContain('ya29.');
		expect(result.summary).not.toContain('secret123');
		expect(result.summary).not.toContain('abc999');
		expect(result.summary).not.toContain('482910');
		expect(result.summary).not.toContain('993821');
		expect(result.summary).not.toContain('MIIEvQ');
		expect(result.summary.length).toBeLessThanOrEqual(500);
	});

	it('strips HTML, base64 attachment blobs, and enforces the 500-char hard limit', () => {
		const html =
			'<div><p>Hello <b>Daniel</b>, your request is approved.</p>' +
			'<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA' +
			'A'.repeat(120) +
			'" />' +
			' Detail: ' +
			'word '.repeat(200) +
			'</div>';
		const result = redactInboundWatchSummary({
			channel: 'messenger',
			sender: 'Alice',
			receivedAt: Date.UTC(2026, 11, 6, 12, 30, 0),
			body: html
		});
		expect(result.summary).toContain('Alice');
		expect(result.summary).toContain('approved');
		expect(result.summary).not.toContain('<div>');
		expect(result.summary).not.toContain('data:image/png;base64');
		expect(result.truncated).toBe(true);
		expect(result.summary.length).toBeLessThanOrEqual(500);
	});
});
