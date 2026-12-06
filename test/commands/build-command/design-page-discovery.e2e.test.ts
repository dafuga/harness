import { cp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from '../../support/cli';
import { withTempDir } from '../../support/temporary';
import { commands, mockDraw } from './designPageDrawFixture';
import type { DesignPagesOutput, SeedCanvasSpec } from './design-page-discovery.e2e.test.types';

const repoRoot = process.cwd();
const deviceTrustCanvases = [
	'hub-connect-device-page',
	'phone-pairing-page',
	'vault-pairing-dialog'
];

async function seedDeviceTrustCanvases(root: string) {
	for (const slug of deviceTrustCanvases) {
		await cp(join(repoRoot, 'designs', slug), join(root, 'designs', slug), { recursive: true });
	}
}

function minimalBoard(title: string, heading: string, body: string) {
	return (
		`<!doctype html><html lang="en"><head><meta charset="utf-8">` +
		`<meta name="artboard-size" content="1440x900"><title>${title}</title>` +
		`<style>:root{--bg:#f2efe3;--tx:#0d1a26}:root[data-theme="dark"]{--bg:#0d1a26;--tx:#f2f5fa}</style>` +
		`</head><body><main><h1>${heading}</h1>${body}</main></body></html>`
	);
}

async function seedCanvas(root: string, spec: SeedCanvasSpec) {
	const dir = join(root, 'designs', spec.slug);
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, 'canvas.json'),
		JSON.stringify(
			{
				schemaVersion: 1,
				title: `${spec.page}: drawn from references`,
				artboards: [{ file: 'Desktop.html', title: `${spec.title}: desktop` }]
			},
			null,
			2
		)
	);
	await writeFile(join(dir, 'Desktop.html'), minimalBoard(spec.title, spec.heading, spec.body));
}

async function runDesignPages(root: string) {
	const result = await runHarness(['design', 'pages', '--json'], root, false, {
		HARNESS_ANALYTICS_DISABLED: '1'
	});
	expect(result.exitCode).toBe(0);
	return JSON.parse(result.stdout) as DesignPagesOutput;
}

test(
	'harness design pages keeps HubConnectDevicePage and excludes PhonePairingPage and VaultPairingDialog',
	() =>
		withTempDir('design-pages-device-trust-', async (root) => {
			await seedDeviceTrustCanvases(root);
			const listed = await runDesignPages(root);
			expect(listed.pages.map((p) => p.page)).toEqual(['HubConnectDevicePage']);
			const flaggedNames = listed.flagged.map((f) => f.page).sort();
			expect(flaggedNames).toEqual(['PhonePairingPage', 'VaultPairingDialog']);
			for (const entry of listed.flagged) {
				expect(entry.reasons.some((r) => /pairing/i.test(r))).toBe(true);
				expect(entry.reasons.some((r) => /duplicate|same flow|HubConnectDevicePage/i.test(r))).toBe(
					true
				);
				expect(entry.duplicateOf).toBe('HubConnectDevicePage');
			}
		}),
	30_000
);

test('repo page discovery removes PhonePairingPage and VaultPairingDialog while keeping HubConnectDevicePage', async () => {
	const listed = await runDesignPages(repoRoot);
	const names = listed.pages.map((p) => p.page);
	expect(names).toContain('HubConnectDevicePage');
	expect(names).not.toContain('PhonePairingPage');
	expect(names).not.toContain('VaultPairingDialog');
	expect(listed.flagged.map((f) => f.page).sort()).toEqual([
		'PhonePairingPage',
		'VaultPairingDialog'
	]);
}, 30_000);

test(
	'harness design pages flags generic near-duplicate pages sharing purpose and key elements',
	() =>
		withTempDir('design-pages-near-dup-', async (root) => {
			const inviteBody =
				`<p>Invite a collaborator to open shared projects.</p>` +
				`<label for="email">Email address</label><input id="email" type="email">` +
				`<label for="role">Project role</label><button type="button">Send invite</button>` +
				`<button type="button">Cancel</button>`;
			await seedCanvas(root, {
				slug: 'project-invite-page',
				page: 'ProjectInvitePage',
				title: 'Invite a collaborator',
				heading: 'Invite a collaborator',
				body: inviteBody
			});
			const dialogWrap =
				`<div class="layer" data-behind><main><h1>Home</h1></main></div>` +
				`<div class="layer stage"><section role="dialog"><h2>Invite a collaborator</h2>${inviteBody}</section></div>`;
			await seedCanvas(root, {
				slug: 'member-invite-dialog',
				page: 'MemberInviteDialog',
				title: 'Invite a collaborator',
				heading: 'Invite a collaborator',
				body: dialogWrap
			});
			const listed = await runDesignPages(root);
			expect(listed.pages).toHaveLength(1);
			expect(listed.flagged).toHaveLength(1);
			expect(listed.flagged[0].reasons.some((r) => /duplicate|purpose|key elements/i.test(r))).toBe(
				true
			);
		}),
	30_000
);

test(
	'harness design page blocks pairing names and near-duplicates before drawing, while HubConnectDevicePage proceeds',
	() =>
		withTempDir('design-page-precheck-', async (root) => {
			await seedDeviceTrustCanvases(root);

			for (const blockedPage of ['PhonePairingPage', 'VaultPairingDialog']) {
				const { receipt, paid, exitCode } = await mockDraw(root, [blockedPage]);
				expect(exitCode).toBe(1);
				expect(receipt.status).toBe('blocked');
				expect(receipt.attempts).toEqual([]);
				expect(receipt.costUsd).toBe(0);
				expect(commands(receipt.tracker, 'flag')).toEqual([]);
				expect(receipt.reason).toMatch(/pairing/i);
				expect(paid).toBe('');
			}

			const nearDup = await mockDraw(root, [
				'ComputerTrustDialog',
				'--goal',
				'Approve a new Harness device with Google sign-in, number match, and Face ID'
			]);
			expect(nearDup.exitCode).toBe(1);
			expect(nearDup.receipt.status).toBe('blocked');
			expect(nearDup.receipt.attempts).toEqual([]);
			expect(nearDup.receipt.reason).toMatch(/duplicate|HubConnectDevicePage/i);

			const pairingPhrase = await mockDraw(root, [
				'HubConnectDevicePage',
				'--goal',
				'Pair a new computer with QR code'
			]);
			expect(pairingPhrase.exitCode).toBe(1);
			expect(pairingPhrase.receipt.status).toBe('blocked');
			expect(pairingPhrase.receipt.attempts).toEqual([]);
			expect(pairingPhrase.receipt.reason).toMatch(/pairing/i);

			const allowed = await mockDraw(root, ['HubConnectDevicePage']);
			expect(allowed.receipt.attempts.length).toBeGreaterThan(0);
			expect(allowed.receipt.reason ?? '').not.toMatch(/pairing naming|near-duplicate/i);
		}),
	90_000
);
