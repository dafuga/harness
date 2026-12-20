import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SecretForm from '../../src/components/projects-sessions/hub-home/SecretForm.svelte';

test('missing or invalid requirement shows unavailable state with no sample data', () => {
	for (const requirement of [
		null,
		undefined,
		{ kind: 'password', label: '   ' },
		{ kind: 'unknown', label: 'Demo key' }
	]) {
		const { body } = render(SecretForm, {
			props: { requirement: requirement as never }
		});
		expect(body).toContain('Secret form unavailable.');
		expect(body).not.toContain('<input');
	}
});

test('unverified web view never renders secret input or exposes secret props', () => {
	const { body } = render(SecretForm, {
		props: {
			requirement: {
				id: 'sec-web',
				kind: 'password',
				label: 'Staging login',
				site: 'https://user:pass@example.test/login?token=leak',
				value: 'SHOULD-NOT-APPEAR',
				secret: 'SECRET-FIXTURE-VALUE'
			} as never,
			onSave: () => {},
			onScanCard: () => {},
			onOpenNative: () => {}
		}
	});
	expect(body).toContain('Staging login');
	expect(body).toContain('Secrets stay on your paired iPhone.');
	expect(body).toContain('Open Vault on iPhone');
	expect(body).not.toContain('<input');
	expect(body).not.toContain('Save to Vault');
	expect(body).not.toContain('Scan card');
	expect(body).not.toContain('user:pass@');
	expect(body).not.toContain('token=leak');
	expect(body).not.toContain('SHOULD-NOT-APPEAR');
	expect(body).not.toContain('SECRET-FIXTURE-VALUE');
});

test('verified native view renders masked password input and rejects unsafe site URLs', () => {
	const { body } = render(SecretForm, {
		props: {
			requirement: {
				id: 'sec-1',
				kind: 'password',
				label: 'Staging login',
				site: 'https://user:pass@example.test/login?token=leak',
				accountHint: 'synthetic-user',
				reason: 'Automated smoke check',
				value: 'SHOULD-NOT-APPEAR',
				secret: 'SECRET-FIXTURE-VALUE'
			} as never,
			verifiedDevice: true,
			onSave: () => {}
		}
	});
	expect(body).toContain('Staging login');
	expect(body).toContain('type="password"');
	expect(body).toContain('autocomplete="new-password"');
	expect(body).toContain('Save to Vault');
	expect(body).not.toContain('Scan card');
	expect(body).not.toContain('user:pass@');
	expect(body).not.toContain('token=leak');
	expect(body).not.toContain('SHOULD-NOT-APPEAR');
	expect(body).not.toContain('SECRET-FIXTURE-VALUE');
});

test('card requirement shows Scan card only on verified native device and saved state omits value', () => {
	const form = render(SecretForm, {
		props: {
			requirement: {
				id: 'card-1',
				kind: 'card',
				label: 'Synthetic test card',
				site: 'https://billing.example.test/checkout'
			},
			verifiedDevice: true,
			onSave: () => {},
			onScanCard: () => {}
		}
	}).body;
	expect(form).toContain('Scan card');
	expect(form).toContain('https://billing.example.test');
	expect(form).not.toContain('/checkout');

	const saved = render(SecretForm, {
		props: {
			requirement: { id: 'card-1', kind: 'card', label: 'Synthetic test card' },
			saved: {
				id: 'card-1',
				kind: 'card',
				label: 'Synthetic test card',
				site: 'https://billing.example.test',
				value: '4111-NEVER-DISPLAY'
			} as never
		}
	}).body;
	expect(saved).toContain('Saved');
	expect(saved).toContain('The value is not shown.');
	expect(saved).not.toContain('4111-NEVER-DISPLAY');
	expect(saved).not.toContain('<input');
});
