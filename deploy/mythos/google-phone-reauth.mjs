import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { URL } from 'node:url';

const POLL_MS = 1000;
const RESEND_AFTER_MS = 30_000;
const PHONE_TAP_WAIT_MS = 120_000;
const DEFAULT_EMAIL = 'danielfugere28@gmail.com';

const GOOGLE_HOSTS = new Set(['accounts.google.com']);
const REJECTED_RE = /\/(?:rejected|deniedsigninrejected|recaptcha|challenge\/(?:pwd|kpe|kpp))/u;
const CHOOSER_RE = /\/(?:accountchooser|signin\/oauth\/accountchooser)/u;
const PASSKEY_RE = /\/signin\/(?:v2\/)?challenge\/pk/u;
const SELECTION_RE = /\/signin\/(?:v2\/)?challenge\/selection/u;
const PHONE_WAIT_RE = /\/signin\/(?:v2\/)?challenge\/(?:dp|az)/u;
const CONSENT_RE = /\/signin\/oauth\/(?:id|consent)/u;
const INTERSTITIAL_RE = /\/(?:signin\/speedbump\/|interstitials\/)/u;

function isTargetHost(url, targetHost) {
	return (
		url.hostname === targetHost &&
		!url.pathname.startsWith('/login') &&
		!url.pathname.startsWith('/oauth2')
	);
}

function notifyPhoneTap(item, pathname) {
	if (!item) return;
	const msg = `Mythos Console re-auth needs Google phone tap on ${DEFAULT_EMAIL} (${pathname}); no password requested.`;
	spawnSync('tracker', ['alert', item, msg], { stdio: 'ignore', timeout: 4000 });
}

async function clickFirstVisible(locator, timeout = 3000) {
	if (!(await locator.isVisible({ timeout }).catch(() => false))) return false;
	await locator.click({ timeout });
	return true;
}

async function handleGoogleStep(page, pathname, email, state) {
	if (REJECTED_RE.test(pathname)) {
		throw new Error(`Google re-auth stopped at non-phone-tap state (${pathname}).`);
	}
	if (CHOOSER_RE.test(pathname)) {
		const row = page.locator(`[data-identifier="${email}" i]`).first();
		if (await clickFirstVisible(row)) return 'chooser';
		const byText = page.getByText(email, { exact: false }).first();
		if (await clickFirstVisible(byText)) return 'chooser-text';
	}
	if (PASSKEY_RE.test(pathname)) {
		if (await clickFirstVisible(page.getByRole('button', { name: /try another way/iu }).first())) {
			return 'passkey-fallback';
		}
	}
	if (SELECTION_RE.test(pathname)) {
		const promptOption = page
			.getByRole('button', { name: /tap yes|google prompt|phone or tablet/iu })
			.first();
		if (await clickFirstVisible(promptOption)) return 'select-phone-prompt';
		const listOption = page.getByRole('link', { name: /tap yes|google prompt/iu }).first();
		if (await clickFirstVisible(listOption)) return 'select-phone-prompt';
	}
	if (CONSENT_RE.test(pathname)) {
		const consentBtn = page.getByRole('button', { name: /continue|allow/iu }).first();
		if (await clickFirstVisible(consentBtn)) return 'consent';
	}
	if (INTERSTITIAL_RE.test(pathname)) {
		const skipBtn = page.getByRole('button', { name: /not now|skip|cancel/iu }).first();
		if (await clickFirstVisible(skipBtn)) return 'interstitial-skip';
	}
	if (PHONE_WAIT_RE.test(pathname)) {
		if (!state.waitStartedAt) {
			state.waitStartedAt = Date.now();
			notifyPhoneTap(state.alertItem, pathname);
		}
		if (!state.resent && Date.now() - state.waitStartedAt >= RESEND_AFTER_MS) {
			state.resent = await clickFirstVisible(
				page.getByRole('button', { name: /resend/iu }).first(),
				1500
			);
		}
		return 'phone-tap-wait';
	}
	return 'waiting';
}

export async function completePhoneTapReauth(page, opts) {
	const targetHost = new URL(opts.keysUrl).hostname;
	const email = opts.email || DEFAULT_EMAIL;
	const state = {
		waitStartedAt: 0,
		resent: false,
		alertItem: opts.alertItem || process.env.MYTHOS_ALERT_ITEM || ''
	};
	const deadline = Date.now() + PHONE_TAP_WAIT_MS + 15_000;
	let clickedLogin = false;

	while (Date.now() < deadline) {
		const current = new URL(page.url());
		if (isTargetHost(current, targetHost)) return true;

		if (current.hostname === targetHost && current.pathname.startsWith('/login') && !clickedLogin) {
			const googleBtn = page.getByRole('button', { name: /continue with google/iu }).first();
			if (await clickFirstVisible(googleBtn, 5000)) {
				clickedLogin = true;
				await page.waitForTimeout(800);
				continue;
			}
			throw new Error('Console login page lacks Continue with Google.');
		}

		if (GOOGLE_HOSTS.has(current.hostname)) {
			await handleGoogleStep(page, current.pathname, email, state);
		}
		await page.waitForTimeout(POLL_MS);
	}
	throw new Error('Timed out waiting for Google phone-tap approval.');
}
