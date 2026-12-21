import type { SecretKind } from './SecretForm.types';

export const KIND_LABELS: Record<SecretKind, string> = {
	password: 'Password',
	card: 'Card number',
	code: 'Verification code',
	key: 'API key'
};

export const safe = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export const asKind = (v: unknown): SecretKind | null =>
	v === 'password' || v === 'card' || v === 'code' || v === 'key' ? v : null;

export function safeSiteOrigin(value: unknown): string {
	const raw = safe(value);
	if (!raw || /\s/.test(raw) || !URL.canParse(raw)) return '';
	const parsed = new URL(raw);
	return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.origin : '';
}
