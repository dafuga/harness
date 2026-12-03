// @harness-uid u_543575go7m
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { siteMatchesHost } from '../../utils/accounts-access/vaultPasswordPolicy';
import type {
	VaultCdpFillResult,
	VaultCdpFillTarget,
	VaultCdpPreflightResult,
	VaultPasswordFillerPort
} from './VaultCdpPasswordFillAdapter.types';
import { CdpPageClient, resolveCdpPageTarget } from './vault-cdp-password-fill-adapter/cdpClient';
import {
	buildCaptureTargetsExpression,
	buildFocusTargetExpression,
	buildPreflightExpression,
	buildVerifyTargetExpression,
	CLEAR_TARGETS_EXPRESSION
} from './vault-cdp-password-fill-adapter/cdpPasswordDom';
import type { DomPreflightInfo } from './vault-cdp-password-fill-adapter/cdpPasswordDom.types';

const PREFLIGHT_ERRORS: Record<string, string> = {
	'focused-not-password': 'Focused element is not a visible, editable masked password field.',
	'selector-not-found': 'Password selector did not match any element on the page.',
	'selector-not-password': 'Selected field is not a visible, editable masked password field.',
	'confirm-not-found': 'Confirm-password selector did not match any element on the page.',
	'confirm-not-password': 'Confirm-password field is not a visible, editable masked password field.'
};

/**
 * Script-only CDP password filler. Verifies site origin and masked password fields before and
 * during fill, injects text solely through CDP Input.insertText, and never reads or returns values.
 */
export class VaultCdpPasswordFillAdapter implements VaultPasswordFillerPort {
	async preflight(options: VaultCdpFillTarget): Promise<VaultCdpPreflightResult> {
		const target = await resolveCdpPageTarget(options.browser, options.site, options.target);
		const client = await CdpPageClient.connect(target.wsUrl);
		try {
			const info = await client.evaluate<DomPreflightInfo>(buildPreflightExpression(options));
			assertValidTarget(options.site, info);
			return {
				targetId: target.targetId,
				hostname: info.hostname,
				fieldCount: info.count,
				hasConfirmField: info.hasConfirm
			};
		} finally {
			await client.close();
		}
	}

	async fill(options: VaultCdpFillTarget, password: Buffer): Promise<VaultCdpFillResult> {
		const target = await resolveCdpPageTarget(options.browser, options.site, options.target);
		const client = await CdpPageClient.connect(target.wsUrl);
		try {
			const captured = await client.evaluate<DomPreflightInfo>(
				buildCaptureTargetsExpression(options)
			);
			assertValidTarget(options.site, captured);
			const text = password.toString('utf8');
			for (let index = 0; index < captured.count; index += 1) {
				await this.fillOneField(client, index, text);
			}
			return {
				targetId: target.targetId,
				hostname: captured.hostname,
				fieldsFilled: captured.count
			};
		} finally {
			await client.evaluate(CLEAR_TARGETS_EXPRESSION).catch(() => undefined);
			await client.close();
		}
	}

	private async fillOneField(client: CdpPageClient, index: number, text: string): Promise<void> {
		const focused = await client.evaluate<boolean>(buildFocusTargetExpression(index));
		if (!focused) {
			throw new ExpectedCliError('Could not focus masked password field during fill.');
		}
		await client.send('Input.insertText', { text });
		const verified = await client.evaluate<boolean>(
			buildVerifyTargetExpression(index, text.length)
		);
		if (!verified) {
			throw new ExpectedCliError('Password field did not accept the expected masked input length.');
		}
	}
}

function assertValidTarget(site: string, info: DomPreflightInfo | undefined): void {
	if (!info || !siteMatchesHost(site, info.hostname)) {
		throw new ExpectedCliError(`Browser tab origin does not match requested site ${site}.`);
	}
	if (!info.ok || info.count < 1) {
		throw new ExpectedCliError(
			PREFLIGHT_ERRORS[info.reason] ?? 'Could not verify a masked password field to fill.'
		);
	}
}
