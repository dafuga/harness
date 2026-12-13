import { describe, expect, test } from 'vitest';
import {
	computeVisualFixtureSha256,
	uiVisualFixtureProps
} from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';
import { uiPartMount } from '../src/commands/development-tooling/factory-command/factoryRunUiFixtureMount';

const PLAN_SHA = 'a'.repeat(64);
const DESIGN_SHA = 'b'.repeat(64);
const PART = 'panel';
const TARGET = 'src/Checkout.svelte';
const COMPONENT = `<script lang="ts">
import type { Snippet } from 'svelte';
let { rows = [], count, title, meta, status, footer }: {
	rows: string[];
	count: number;
	title?: string;
	meta?: { id: string };
	status?: 'open' | 'closed';
	footer?: Snippet;
} = $props();
</script>
<section data-part="panel">{rows.join(',')}{count}{title}{meta?.id}{status}{@render footer?.()}</section>`;

function makeFixture(
	overrides: Partial<{
		planSha256: string;
		designBindingSha256: string;
		visualFixtureSha256: string;
		part: string;
		target: string;
		state: string;
		props: Record<string, unknown>;
	}> = {}
) {
	const planSha256 = overrides.planSha256 ?? PLAN_SHA;
	const designBindingSha256 = overrides.designBindingSha256 ?? DESIGN_SHA;
	const part = overrides.part ?? PART;
	const target = overrides.target ?? TARGET;
	const state = overrides.state;
	const props = overrides.props ?? {
		rows: ['Synthetic invoice'],
		count: 2,
		meta: { id: 'inv-1' },
		status: 'open',
		footer: { snippetText: '</span><img src=x> & linked' }
	};
	const visualFixtureSha256 =
		overrides.visualFixtureSha256 ??
		computeVisualFixtureSha256({
			planSha256,
			designBindingSha256,
			part,
			target,
			state,
			props
		});
	return {
		planSha256,
		designBindingSha256,
		visualFixtureSha256,
		part,
		target,
		...(state !== undefined ? { state } : {}),
		props
	};
}

function makeRequest(
	fixtureOverrides: Parameters<typeof makeFixture>[0] = {},
	requestOverrides: Record<string, unknown> = {}
) {
	const visualFixture = makeFixture(fixtureOverrides);
	return {
		part: PART,
		target: TARGET,
		planSha256: PLAN_SHA,
		'prepared-targets': [
			{
				part: PART,
				target: TARGET,
				path: TARGET,
				componentName: 'Checkout',
				content: 'Inspect checkout',
				sharedDependencies: [],
				planSha256: PLAN_SHA
			}
		],
		visualFixture,
		...requestOverrides
	};
}

describe('factoryRunUiVisualFixture', () => {
	test('accepts plan-bound fixture, verifies digest regardless of key order, and mounts safely', async () => {
		const orderedProps = {
			count: 2,
			meta: { b: 2, a: 1 },
			rows: ['Synthetic invoice'],
			status: 'open',
			footer: { snippetText: '<b>Safe</b>' }
		};
		const digest = computeVisualFixtureSha256({
			planSha256: PLAN_SHA,
			designBindingSha256: DESIGN_SHA,
			part: PART,
			target: TARGET,
			props: {
				footer: { snippetText: '<b>Safe</b>' },
				status: 'open',
				rows: ['Synthetic invoice'],
				meta: { a: 1, b: 2 },
				count: 2
			}
		});
		const request = makeRequest({ props: orderedProps, visualFixtureSha256: digest });
		expect(uiVisualFixtureProps(request)).toEqual(orderedProps);

		const mounted = await uiPartMount(request, TARGET, COMPONENT);
		expect(mounted.fixture).toBe(true);
		expect(mounted.entry).toContain('&lt;b&gt;Safe&lt;/b&gt;');
		expect(mounted.entry).not.toContain('<b>Safe</b>');
	});

	test('binds non-default state consistently', () => {
		const request = makeRequest({ state: 'empty', props: { rows: [], count: 0 } }, { state: ' empty ' });
		expect(uiVisualFixtureProps(request)).toEqual({ rows: [], count: 0 });
	});

	test('fails closed on mismatched plan, part, target, state, prepared-targets, or digests', () => {
		const cases = [
			makeRequest({}, { visualFixture: null }),
			makeRequest({}, { planSha256: 'bad' }),
			makeRequest({}, { state: '   ' }),
			makeRequest({ planSha256: 'f'.repeat(64) }),
			makeRequest({ part: 'other' }),
			makeRequest({ target: 'src/Other.svelte' }),
			makeRequest({ state: 'loading' }, { state: 'empty' }),
			makeRequest({}, { 'prepared-targets': [] }),
			(() => {
				const req = makeRequest();
				(req.visualFixture as Record<string, unknown>).props = { rows: ['Tampered'], count: 2 };
				return req;
			})(),
			(() => {
				const req = makeRequest();
				(req.visualFixture as Record<string, unknown>).designBindingSha256 = 'e'.repeat(64);
				return req;
			})(),
			(() => {
				const req = makeRequest();
				(req.visualFixture as Record<string, unknown>).extra = true;
				return req;
			})(),
			makeRequest({
				props: JSON.parse('{"rows":["ok"],"count":1,"__proto__":{"polluted":true}}')
			}),
			makeRequest({
				props: { rows: ['ok'], count: 1, meta: { constructor: 'bad' } }
			})
		];
		for (const req of cases) {
			expect(() => uiVisualFixtureProps(req)).toThrowError(
				expect.objectContaining({ code: 'PART_REVIEW_FAILED' })
			);
		}
	});

	test('preserves pinned Vault clearance and rejects tampered or spoofed clearance', async () => {
		const vaultTarget = 'packages/hub/src/components/projects-sessions/VaultChief.svelte';
		const vaultSource = `<script lang="ts">
let { chiefLabel, phoneLabel }: { chiefLabel: string; phoneLabel: string } = $props();
</script>
<div data-part="vault-chief" data-chief-label={chiefLabel} data-phone-label={phoneLabel} aria-hidden="true"></div>`;
		const vaultFixture = {
			planSha256: '4236cdbc7f1327aee91a57f163f9a90fba5f5c74f0ec8c0ae02850b503f5bd97',
			designBindingSha256: 'e004835fdff63f3e6c830f87c006806f2c89dc63be149338e7c48f5e5bb849bf',
			visualFixtureSha256: 'd89d8d549f344e5bb3d487f30acf75fbe079dd9f714b9a6861c81fbc8f57dd1f',
			part: 'vault-chief',
			target: vaultTarget,
			props: { chiefLabel: 'Chief of Staff', phoneLabel: 'Chief' }
		};
		const vaultReq = {
			part: 'vault-chief',
			target: vaultTarget,
			planSha256: vaultFixture.planSha256,
			visualFixture: vaultFixture
		};
		const mounted = await uiPartMount(vaultReq, vaultTarget, vaultSource);
		expect(mounted).toMatchObject({
			fixture: true,
			mount: {
				target: vaultTarget,
				props: { chiefLabel: 'Chief of Staff', phoneLabel: 'Chief' }
			}
		});

		expect(() =>
			uiVisualFixtureProps({
				...vaultReq,
				visualFixture: { ...vaultFixture, visualFixtureSha256: '0'.repeat(64) }
			})
		).toThrowError(expect.objectContaining({ code: 'PART_REVIEW_FAILED' }));

		expect(() =>
			uiVisualFixtureProps({
				...vaultReq,
				visualFixture: { ...vaultFixture, props: { chiefLabel: 'Chief of Staff' } }
			})
		).toThrowError(expect.objectContaining({ code: 'PART_REVIEW_FAILED' }));

		expect(() =>
			uiVisualFixtureProps({
				part: 'other',
				target: 'src/Other.svelte',
				planSha256: vaultFixture.planSha256,
				visualFixture: { ...vaultFixture, part: 'other', target: 'src/Other.svelte' }
			})
		).toThrowError(expect.objectContaining({ code: 'PART_REVIEW_FAILED' }));
	});

	test('enforces type-safe component prop fields and required props at mount', async () => {
		const badPropsList: Record<string, unknown>[] = [
			{ rows: ['ok'] }, // missing required count
			{ rows: [123], count: 1 }, // wrong array element type
			{ rows: ['ok'], count: '1' }, // wrong number type
			{ rows: ['ok'], count: 1, meta: 'not-object' }, // wrong object type
			{ rows: ['ok'], count: 1, status: 'pending' }, // wrong union literal
			{ rows: ['ok'], count: 1, unknownProp: true } // undeclared prop
		];
		for (const badProps of badPropsList) {
			const req = makeRequest({ props: badProps });
			await expect(uiPartMount(req, TARGET, COMPONENT)).rejects.toMatchObject({
				code: 'PART_REVIEW_FAILED'
			});
		}
	});
});
