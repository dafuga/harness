import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import AccountSignIn from '../../src/components/accounts-access/AccountSignIn.svelte';
import type { NativeHostedStatus } from '../../src/models/projects-sessions/ProjectContext.types';

const handoff = (userCode: string, verificationUrl: string) => ({
	userCode,
	verificationUrl,
	expiresAt: '2026-12-20T12:00:00.000Z',
	interval: 2
});

function renderSignIn(status?: NativeHostedStatus, error = '', busy = false) {
	return render(AccountSignIn, {
		props: { status, error, busy, connect: vi.fn(), retry: vi.fn(), cancel: vi.fn() }
	}).body;
}

test('loading state shows startup status with no sign-in actions', () => {
	const body = renderSignIn();
	expect(body).toContain('Loading Harness…');
	expect(body).not.toContain('Sign in with Google');
	expect(body).not.toContain('Cancel');
});

test('blank or whitespace userCode keeps waiting for Google with a Cancel button', () => {
	const url = 'https://hub.example.invalid/native/handoff-1';
	const body = renderSignIn({ state: 'pending', configured: true, handoff: handoff('   ', url) });
	expect(body).toContain('Waiting for Google…');
	expect(body).not.toContain('Enter this code on the Harness Hub.');
	expect(body).toContain('action-button');
	expect(body).toContain('Cancel');
});

test('device authorization shows the code and only plain approval addresses', () => {
	const safe = 'https://hub.example.invalid/native/handoff-1';
	const shown = renderSignIn({
		state: 'pending',
		configured: true,
		handoff: handoff('ABCD-EFGH', safe)
	});
	expect(shown).toContain('Enter this code on the Harness Hub.');
	expect(shown).toContain('ABCD-EFGH');
	expect(shown).toContain(safe);
	expect(shown).toContain('Cancel');

	const hidden = renderSignIn(
		{
			state: 'pending',
			configured: true,
			handoff: handoff('ABCD-EFGH', `${safe}?code=ABCD-EFGH`)
		},
		'',
		true
	);
	expect(hidden).toContain('ABCD-EFGH');
	expect(hidden).not.toContain('?code=ABCD-EFGH');
	expect(hidden).toMatch(/<button[^>]*disabled[^>]*>[\s\S]*?Cancel/);
});

test('unavailable, failed check and ended sign-in states offer recovery controls', () => {
	const unavailable = renderSignIn({ state: 'signed-out', configured: false });
	expect(unavailable).toContain('Sign-in is unavailable for this build.');
	expect(unavailable).toContain('Try again');
	expect(unavailable).not.toContain('Sign in with Google');

	const failedCheck = renderSignIn(undefined, 'Could not confirm sign-in. Try again.');
	expect(failedCheck).toContain('Could not confirm sign-in. Try again.');
	expect(failedCheck).toContain('Try again');
	expect(failedCheck).not.toContain('Sign-in is unavailable for this build.');

	const ended = renderSignIn(
		{ state: 'signed-out', configured: true },
		'Sign-in ended. Try again.'
	);
	expect(ended).toContain('Sign-in ended. Try again.');
	expect(ended).toContain('Sign in with Google');
	expect(ended).toContain('Use a one-time code');
});
