import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Page } from '@playwright/test';
import { mediaFacts } from '../../../utils/verification-evidence/mediaFacts';
import { formatDeadControlIssues, verifyInteractiveControls } from './factoryRunUiControlCheck';
import {
	detectUnruledFilterButtonsOnPage,
	sweepFilterButtonsOnPage,
	verifyActiveFilterOnPage
} from './factoryRunUiFilterSweep';
import type { UiFilterRule } from './uiWiringFilterRules';
import { viewportNameForWidth, type ViewportDesignSpecs } from './factoryRunUiDesignSpecs';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot,
	verifySharedComponentParents
} from './factoryRunUiEyeChecks';
import { verifyPageContent } from './factoryRunUiPageProof';
import type { CapturedUiPartShot, ObserveUiPartOptions } from './factoryRunUiPartCapture.types';
import {
	classifyUiPartKind,
	formatRenderFailure,
	inspectUiPart,
	requireUiPartProof,
	verifyClearance
} from './factoryRunUiPartInspect';
import { UI_SCREENSHOT_VIEWPORTS } from './factoryRunUiScreenshotProofCollect';
import { uiStage } from './factoryRunUiStage';
import { executeStateReach, type UiStateReach } from './factoryRunUiStateReach';
import { isVaultClearance } from './factoryUiClearance';

export type { CapturedUiPartShot, UiPartSaveProof } from './factoryRunUiPartCapture.types';
export { classifyUiPartKind } from './factoryRunUiPartInspect';
export { saveFailedUiPartShots, saveUiPart } from './factoryRunUiPartSave';

const origin = 'https://candidate.invalid';
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

async function runEyeChecksForViewport(
	page: Page,
	part: string,
	width: number,
	height: number,
	options: ObserveUiPartOptions
): Promise<void> {
	const { mount, state, allowEmpty, designSpecs } = options;
	const partKind = classifyUiPartKind(part, mount?.target);
	const isHeading = partKind === 'heading';
	const isPage = partKind === 'page' && !isVaultClearance(part, mount?.target ?? '');
	const isChildComponent = partKind === 'card' && !isVaultClearance(part, mount?.target ?? '');
	if (!(isHeading || isPage || isChildComponent || part.endsWith('Shell')) || (allowEmpty && state === 'empty')) {
		return;
	}
	const snap = await collectRenderedDomSnapshot(page, part, part.endsWith('Shell'));
	const expectedTitle =
		isHeading && typeof mount?.props?.title === 'string' && mount.props.title.trim()
			? mount.props.title.trim()
			: undefined;
	const shellSpec = part.endsWith('Shell')
		? designSpecs?.[viewportNameForWidth(width)] ?? { expectedSections: [], componentKind: 'shell' as const, requireActiveNav: true }
		: undefined;
	const fixtureProps = mount?.props;
	const eyeIssues = auditRenderedDomIssues(
		snap,
		isHeading
			? { expectedSections: [], componentKind: 'heading', expectedTitle, state, fixtureProps }
			: shellSpec
				? { ...shellSpec, fixtureProps }
				: isPage
					? { expectedSections: [], requireFlushRoot: true, componentKind: 'page', state, fixtureProps }
					: isChildComponent
						? { expectedSections: [], componentKind: 'card', state, fixtureProps }
						: fixtureProps
							? { expectedSections: [], state, fixtureProps }
							: undefined
	);
	const isSharedComp =
		!part.endsWith('Shell') &&
		(isHeading || (Boolean(mount?.target) && !mount!.target.includes('/pages/') && !isVaultClearance(part, mount!.target)));
	if (isSharedComp) eyeIssues.push(...(await verifySharedComponentParents(page, part)));
	if (isPage && width === 1440 && (state === 'populated' || state === 'default')) {
		const controlResult = await verifyInteractiveControls(page, { part, reloadUrl: origin + '/' });
		eyeIssues.push(...formatDeadControlIssues(controlResult));
		if (options.filterRules?.length && mount?.props) {
			eyeIssues.push(...(await sweepFilterButtonsOnPage(page, mount.props, options.filterRules, origin + '/')));
		}
	}
	requireUiPartProof(
		!eyeIssues.length,
		`Eye review hard check failed (state="${state}", part="${part}", viewport=${width}x${height}): ${eyeIssues.slice(0, 4).join(' / ')}`
	);
}

async function captureViewportShot(page: Page, width: number, height: number): Promise<CapturedUiPartShot> {
	const bytes = await uiStage('screenshot-' + width, () => page.screenshot({ type: 'png', timeout: 10000 }));
	const facts = mediaFacts(bytes, 'image/png');
	requireUiPartProof(isDeepStrictEqual(facts, { kind: 'image', width, height }), 'Invalid capture');
	const fullBytes = await uiStage('screenshot-full-' + width, () =>
		page.screenshot({ type: 'png', fullPage: true, timeout: 10000 })
	);
	const fullFacts = mediaFacts(fullBytes, 'image/png');
	requireUiPartProof(
		'kind' in fullFacts && fullFacts.kind === 'image' && fullFacts.width > 0 && fullFacts.height > 0,
		'Invalid full-page capture'
	);
	const fullImageFacts = fullFacts as { kind: 'image'; width: number; height: number };
	return {
		width,
		height,
		bytes,
		sha256: hash(bytes),
		fullPage: { width: fullImageFacts.width, height: fullImageFacts.height, bytes: fullBytes, sha256: hash(fullBytes) }
	};
}

async function observe(page: Page, part: string, [width, height]: number[], options: ObserveUiPartOptions) {
	const { fixture, mount, state, allowEmpty, onViewport, reach } = options;
	onViewport?.(`${width}x${height}`);
	const errors: string[] = [];
	const onPageError = (err: Error) => errors.push(err.message || String(err));
	const onConsole = (msg: { type(): string; text(): string }) => {
		if (msg.type() === 'error') errors.push(msg.text());
	};
	page.on('pageerror', onPageError);
	page.on('console', onConsole);
	try {
		await uiStage('viewport-' + width, () => page.setViewportSize({ width, height }));
		await uiStage('navigate-' + width, () => page.goto(origin + '/', { waitUntil: 'load', timeout: 15000 }));
		await page.mouse?.move(0, 0).catch(() => {});
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.()).catch(() => {});
		if (reach) {
			await uiStage('reach-' + width, () => executeStateReach(page, part, state, reach));
			await page.mouse?.move(0, 0).catch(() => {});
			await page
				.evaluate(
					() =>
						new Promise<void>((resolve) => {
							(document.activeElement as HTMLElement | null)?.blur?.();
							requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
						})
				)
				.catch(() => {});
		} else if (state === 'populated' && part === 'HubNeedsYouAnswerPage') {
			await uiStage('reach-populated-' + width, () =>
				executeStateReach(page, part, state, { clicks: [], expectedActionCalls: 0, expectDisabledBefore: ['button#pg-submit-answer'] })
			);
		}
		const matches = await inspectUiPart(page, part, fixture, width);
		const expected = { part, visible: true, meaningful: true, fits: true };
		if (fixture && mount && isVaultClearance(part, mount.target)) {
			await verifyClearance(page, mount.props);
			expected.meaningful = false;
		} else if (fixture && allowEmpty && state === 'empty' && matches.length === 1 && !matches[0].meaningful) {
			expected.meaningful = false;
		}
		const shot = await captureViewportShot(page, width, height);
		const core = matches.map(({ part: p, visible, meaningful, fits }) => ({ part: p, visible, meaningful, fits }));
		try {
			requireUiPartProof(
				isDeepStrictEqual(core, [expected]),
				formatRenderFailure(part, state, width, height, matches, expected, errors)
			);
			if (mount && !part.endsWith('Shell') && !isVaultClearance(part, mount.target)) {
				if (!options.filterRules?.length && state !== 'empty' && classifyUiPartKind(part, mount.target) === 'page') {
					const unruled = await detectUnruledFilterButtonsOnPage(page, part);
					if (unruled.length) {
						throw Object.assign(new Error(`COMMAND_FAULT: ${unruled.join(' / ')}`), {
							code: 'PART_REVIEW_FAILED',
							stage: 'input'
						});
					}
				}
				await verifyPageContent(page, part, width, mount, options.filterRule);
			}
			if (options.filterRule && mount?.props) {
				const filterIssues = await verifyActiveFilterOnPage(page, mount.props, options.filterRule);
				requireUiPartProof(
					!filterIssues.length,
					`Filter effect check failed (state="${state}", part="${part}", viewport=${width}x${height}): ${filterIssues.join(' / ')}`
				);
			}
			await runEyeChecksForViewport(page, part, width, height, options);
		} catch (checkError) {
			if (checkError && typeof checkError === 'object') (checkError as { shot?: typeof shot }).shot = shot;
			throw checkError;
		}
		return shot;
	} finally {
		page.off?.('pageerror', onPageError);
		page.off?.('console', onConsole);
	}
}

export async function captureUiPart(
	page: Page,
	part: string,
	fixture: boolean,
	mount?: Parameters<typeof verifyPageContent>[3],
	state = 'default',
	onViewport?: (vp: string) => void,
	allowEmpty = false,
	designSpecs?: ViewportDesignSpecs,
	reach?: UiStateReach,
	filterRule?: UiFilterRule,
	filterRules?: readonly UiFilterRule[]
) {
	const sizes = UI_SCREENSHOT_VIEWPORTS.map(({ width, height }) => [width, height]);
	const shots: CapturedUiPartShot[] = [];
	const failures: Array<{ error: unknown; message: string }> = [];
	for (const size of sizes) {
		try {
			shots.push(await observe(page, part, size, { fixture, mount, state, allowEmpty, onViewport, designSpecs, reach, filterRule, filterRules }));
		} catch (error) {
			const attached = error && typeof error === 'object' ? (error as { shot?: CapturedUiPartShot }).shot : undefined;
			if (attached) shots.push(attached);
			failures.push({ error, message: error instanceof Error ? error.message : String(error) });
		}
	}
	if (failures.length === 1) {
		const single = failures[0].error;
		if (single && typeof single === 'object' && shots.length) (single as { failedShots?: typeof shots }).failedShots = shots;
		throw single;
	}
	if (failures.length > 1) {
		throw Object.assign(new Error(failures.map((f) => f.message).join(' ; ')), {
			code: 'PART_REVIEW_FAILED',
			...(shots.length ? { failedShots: shots } : {})
		});
	}
	return shots;
}
