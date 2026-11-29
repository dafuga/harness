import { expect, type Locator, type Page } from '../../../../test/support/browserTest';
import type {
	CosTranscriptEntry,
	CosTranscriptSnapshot
} from '../../../../src/utils/projects-sessions/cosTranscript.types';

const sampleToken = 'sk-' + 'W'.repeat(24);
export const reply = 'Shipping it now.';

function row(sequence: number, kind: CosTranscriptEntry['kind'], text: string): CosTranscriptEntry {
	const id = `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
	return { id: kind === 'reset' ? 'reset-' + id : id, kind, text, at: new Date().toISOString() };
}

export function initialTranscript(): CosTranscriptSnapshot {
	return {
		connected: true,
		entries: [
			row(1, 'assistant', 'Previous conversation'),
			row(2, 'system', 'Fixture automated tick')
		]
	};
}

export function finishTranscript(transcript: CosTranscriptSnapshot, messageId: string) {
	transcript.entries.push(
		row(3, 'reset', 'Chief of Staff started a new session'),
		{ ...row(4, 'daniel', 'Ship the hub release'), messageId },
		row(
			5,
			'assistant',
			`**${reply}** [Release notes](https://example.invalid/release). ${sampleToken}\n\n<img src=x onerror="window.cosUnsafe=1">`
		)
	);
}

export async function expectTranscript(page: Page, chat: Locator) {
	await expect(chat.getByText('Chief of Staff started a new session')).toBeAttached();
	await expect(chat.getByText('Previous conversation')).toBeAttached();
	const automated = chat.getByText(/^Automated tick ·/);
	await expect(automated).toBeAttached();
	await expect(chat.getByText('Fixture automated tick')).toBeHidden();
	await expect(chat.locator('strong').filter({ hasText: reply })).toBeVisible();
	await expect(chat.getByRole('link', { name: 'Release notes' })).toHaveAttribute(
		'href',
		'https://example.invalid/release'
	);
	await expect(chat.getByText('[redacted]', { exact: false })).toBeVisible();
	await expect(chat.getByText(sampleToken, { exact: false })).toHaveCount(0);
	await expect(chat.locator('.hd-markdown img')).toHaveCount(0);
	// Check only the test account’s Home display cache.
	const cached = await page.evaluate(() =>
		Object.keys(localStorage)
			.filter((key) => key.startsWith('harness:home:v1:'))
			.map((key) => localStorage.getItem(key))
			.join('')
	);
	expect(cached).not.toContain(reply);
	expect(cached).not.toContain('Previous conversation');
}

export async function addCosMockBadge(page: Page) {
	await page.addInitScript(() => {
		document.addEventListener('DOMContentLoaded', () => {
			const badge = document.createElement('strong');
			badge.textContent = 'MOCK';
			const follow = () => {
				const dialog = document.querySelector('dialog[open]');
				const parent = dialog ?? document.body;
				if (badge.parentNode === parent) return;
				badge.style.cssText = [
					dialog ? 'position:absolute;right:58px;top:12px' : 'position:fixed;left:16px;top:64px',
					'z-index:999999;padding:4px 8px;border-radius:6px;background:#231751;color:#fff;font:600 14px system-ui;pointer-events:none'
				].join(';');
				parent.append(badge);
			};
			new MutationObserver(follow).observe(document.body, {
				attributes: true,
				attributeFilter: ['open'],
				childList: true,
				subtree: true
			});
			follow();
		});
	});
}
