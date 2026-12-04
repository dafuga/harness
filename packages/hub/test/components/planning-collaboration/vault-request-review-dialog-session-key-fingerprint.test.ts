import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultRequestReviewDialogSessionKeyFingerprint from '../../../src/components/planning-collaboration/VaultRequestReviewDialogSessionKeyFingerprint.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('VaultRequestReviewDialogSessionKeyFingerprint shows its heading and fingerprint from props', () => {
	const design = render(VaultRequestReviewDialogSessionKeyFingerprint, {
		props: { heading: 'Session key fingerprint', fingerprint: 'SHA256:4f:9a:1c:7e:22:b0' }
	});
	expect(visibleText(design.body)).toBe('Session key fingerprint SHA256:4f:9a:1c:7e:22:b0');

	const other = render(VaultRequestReviewDialogSessionKeyFingerprint, {
		props: { heading: 'Device key', fingerprint: 'SHA256:aa:bb:cc:dd:ee:ff' }
	});
	expect(visibleText(other.body)).toBe('Device key SHA256:aa:bb:cc:dd:ee:ff');
});
