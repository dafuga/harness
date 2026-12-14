import { isVaultClearance } from './factoryUiClearance';
import { UI_SCREENSHOT_VIEWPORTS } from './factoryRunUiScreenshotProofCollect';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { Page } from '@playwright/test';
import { mediaFacts } from '../../../utils/verification-evidence/mediaFacts';
import { verifyPageContent } from './factoryRunUiPageProof';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot,
	verifySharedComponentParents
} from './factoryRunUiEyeChecks';
import {
	formatDeadControlIssues,
	verifyInteractiveControls
} from './factoryRunUiControlCheck';
import { executeStateReach, type UiStateReach } from './factoryRunUiStateReach';
import { viewportNameForWidth, type ViewportDesignSpecs } from './factoryRunUiDesignSpecs';
import { uiStage } from './factoryRunUiStage';
import { uiScreenshotTargetKind, uiScreenshotViewportForSize } from './factoryRunUiScreenshotProof';

const origin = 'https://candidate.invalid';
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
function requireProof(condition: unknown, reason: string): asserts condition {
	if (!condition) throw Object.assign(new Error(reason), { code: 'PART_REVIEW_FAILED' });
}

async function inspect(page: Page, part: string, fixture: boolean, width: number) {
	const results = await uiStage('inspect-' + width, () =>
		page.locator('[data-part]').evaluateAll(
			(nodes, selected) => {
				const part = typeof selected === 'string' ? selected : selected.part;
				const hasContent = (node: Element) => {
					const label = (node as HTMLElement).innerText?.trim();
					return Boolean(
						label ||
						(typeof selected === 'string'
							? node.querySelector('svg,img,button,input')
							: Array.from(node.querySelectorAll('img,svg')).some((image) => {
									const rect = image.getBoundingClientRect();
									const drawn =
										image.tagName === 'IMG'
											? (image as HTMLImageElement).naturalWidth > 0
											: image.querySelector('path,circle,rect,polygon,line,use');
									return (
										drawn &&
										rect.width > 0 &&
										rect.height > 0 &&
										image.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
									);
								}))
					);
				};
				return nodes.map((node) => {
					const view = node.ownerDocument.defaultView!;
					if (node.getAttribute('data-part') === part) {
						// Centering tall pages would scroll the verified top inset out of the capture.
						if (node.ownerDocument.body.hasAttribute('data-hub-page'))
							view.scrollTo({ top: 0, left: 0, behavior: 'instant' });
						else node.scrollIntoView({ block: 'center', behavior: 'instant' });
					}
					const box = node.getBoundingClientRect();
					const painted = node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
					const inView = box.bottom > 0 && box.top < view.innerHeight;
					const visible = painted && box.width > 0 && box.height > 0 && inView;
					const meaningful = hasContent(node);
					const contained = view.document.documentElement.scrollWidth <= view.innerWidth;
					const fits = contained && box.left >= 0 && box.right <= view.innerWidth;
					const tag = node.tagName.toLowerCase();
					const cls = typeof (node as HTMLElement).className === 'string' ? (node as HTMLElement).className.trim() : '';
					const el = `<${tag} data-part="${node.getAttribute('data-part') ?? ''}"${cls ? ` class="${cls}"` : ''}>`;
					const textLen = ((node as HTMLElement).innerText ?? '').trim().length;
					return {
						part: node.getAttribute('data-part'),
						visible,
						meaningful,
						fits,
						el,
						box: `${Math.round(box.width)}x${Math.round(box.height)}`,
						scroll: `${view.document.documentElement.scrollWidth}/${view.innerWidth}`,
						textLen
					};
				});
			},
			fixture ? { part } : part
		)
	);
	return results.filter((result) => result.part === part);
}

function formatRenderFailure(
	part: string,
	state: string,
	width: number,
	height: number,
	matches: Awaited<ReturnType<typeof inspect>>,
	expected: { visible: boolean; meaningful: boolean; fits: boolean },
	errors: readonly string[] = []
): string {
	const prefix = `Invalid rendered part (state="${state}", part="${part}", viewport=${width}x${height}`;
	const errSuffix = errors.length ? ` consoleErrors=[${errors.slice(0, 3).join(' | ')}]` : '';
	if (matches.length === 0) return `${prefix}, check=missing-element): found 0 elements${errSuffix}`;
	if (matches.length > 1) return `${prefix}, check=duplicate-element): matches=${matches.length}${errSuffix}`;
	const m = matches[0];
	const failed = (['visible', 'meaningful', 'fits'] as const).filter((k) => m[k] !== expected[k]);
	return `${prefix}, check=${failed.join(',') || 'mismatch'}): element=${m.el} box=${m.box} scroll=${m.scroll} textLen=${m.textLen}${errSuffix}`;
}

// A shell-owned launcher has no page content. Its isolated target must instead
// prove an empty, inert clearance box carrying the two approved label bindings.
async function verifyClearance(page: Page, props: Record<string, unknown>) {
	const valid = await page.locator('[data-part="vault-chief"]').evaluateAll(
		(nodes, labels) => {
			if (nodes.length !== 1) return false;
			const node = nodes[0] as HTMLElement;
			const box = node.getBoundingClientRect();
			const view = node.ownerDocument.defaultView!;
			const style = view.getComputedStyle(node);
			const empty = node.matches('div[aria-hidden="true"]:empty') && node.tabIndex < 0;
			const space =
				box.height >= 44 && box.height <= view.innerHeight && box.width >= view.innerWidth / 2;
			const bound =
				node.dataset.chiefLabel === labels.chief && node.dataset.phoneLabel === labels.phone;
			const controls = node.ownerDocument.querySelector(
				'button,a,input,select,textarea,[role="button"]'
			);
			return [empty, space, bound, !controls, style.pointerEvents === 'none'].every(Boolean);
		},
		{ chief: props.chiefLabel, phone: props.phoneLabel }
	);
	requireProof(valid, 'Invalid rendered part');
}

export function classifyUiPartKind(
	part: string,
	target?: string
): 'shell' | 'heading' | 'page' | 'card' {
	if (part.endsWith('Shell')) return 'shell';
	if (part.endsWith('Heading')) return 'heading';
	if (target) {
		return target.includes('/pages/') ? 'page' : 'card';
	}
	if (
		part.endsWith('Page') ||
		(/^Project[A-Z]/.test(part) && !part.endsWith('Card') && !part.endsWith('Widget'))
	) {
		return 'page';
	}
	return 'card';
}

async function observe(
	page: Page,
	part: string,
	[width, height]: number[],
	{
		fixture,
		mount,
		state,
		allowEmpty,
		onViewport,
		designSpecs,
		reach
	}: {
		fixture: boolean;
		mount?: Parameters<typeof verifyPageContent>[3];
		state: string;
		allowEmpty?: boolean;
		onViewport?: (vp: string) => void;
		designSpecs?: ViewportDesignSpecs;
		reach?: UiStateReach;
	}
) {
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
		await uiStage('navigate-' + width, () =>
			page.goto(origin + '/', { waitUntil: 'load', timeout: 15000 })
		);
		await page.mouse?.move(0, 0).catch(() => {});
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.()).catch(() => {});
		if (reach) {
			await uiStage('reach-' + width, () => executeStateReach(page, part, state, reach));
			await page.mouse?.move(0, 0).catch(() => {});
			await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.()).catch(() => {});
		} else if (state === 'populated' && part === 'HubNeedsYouAnswerPage') {
			await uiStage('reach-populated-' + width, () =>
				executeStateReach(page, part, state, {
					clicks: [],
					expectedActionCalls: 0,
					expectDisabledBefore: ['button#pg-submit-answer']
				})
			);
		}
		const matches = await inspect(page, part, fixture, width);
		const expected = { part, visible: true, meaningful: true, fits: true };
		if (fixture && mount && isVaultClearance(part, mount.target)) {
			await verifyClearance(page, mount.props);
			expected.meaningful = false;
		} else if (fixture && allowEmpty && state === 'empty' && matches.length === 1 && !matches[0].meaningful) {
			expected.meaningful = false;
		}
		const bytes = await uiStage('screenshot-' + width, () =>
			page.screenshot({ type: 'png', timeout: 10000 })
		);
		const facts = mediaFacts(bytes, 'image/png');
		requireProof(isDeepStrictEqual(facts, { kind: 'image', width, height }), 'Invalid capture');
		const fullBytes = await uiStage('screenshot-full-' + width, () =>
			page.screenshot({ type: 'png', fullPage: true, timeout: 10000 })
		);
		const fullFacts = mediaFacts(fullBytes, 'image/png');
		requireProof(
			'kind' in fullFacts && fullFacts.kind === 'image' && fullFacts.width > 0 && fullFacts.height > 0,
			'Invalid full-page capture'
		);
		const fullImageFacts = fullFacts as { kind: 'image'; width: number; height: number };
		const shot = {
			width,
			height,
			bytes,
			sha256: hash(bytes),
			fullPage: {
				width: fullImageFacts.width,
				height: fullImageFacts.height,
				bytes: fullBytes,
				sha256: hash(fullBytes)
			}
		};
		const core = matches.map(({ part: p, visible, meaningful, fits }) => ({
			part: p,
			visible,
			meaningful,
			fits
		}));
		try {
			requireProof(
				isDeepStrictEqual(core, [expected]),
				formatRenderFailure(part, state, width, height, matches, expected, errors)
			);
			if (mount && !part.endsWith('Shell') && !isVaultClearance(part, mount.target))
				await verifyPageContent(page, part, width, mount);
			const partKind = classifyUiPartKind(part, mount?.target);
			const isHeading = partKind === 'heading';
			const isPage = partKind === 'page' && !isVaultClearance(part, mount?.target ?? '');
			const isChildComponent = partKind === 'card' && !isVaultClearance(part, mount?.target ?? '');
			if ((isHeading || isPage || isChildComponent || part.endsWith('Shell')) && !(allowEmpty && state === 'empty')) {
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
				if (isSharedComp) {
					eyeIssues.push(...(await verifySharedComponentParents(page, part)));
				}
				if (isPage && width === 1440 && (state === 'populated' || state === 'default')) {
					const controlResult = await verifyInteractiveControls(page, {
						part,
						reloadUrl: origin + '/'
					});
					eyeIssues.push(...formatDeadControlIssues(controlResult));
				}
				requireProof(
					!eyeIssues.length,
					`Eye review hard check failed (state="${state}", part="${part}", viewport=${width}x${height}): ${eyeIssues.slice(0, 4).join(' / ')}`
				);
			}
		} catch (checkError) {
			if (checkError && typeof checkError === 'object') {
				(checkError as { shot?: typeof shot }).shot = shot;
			}
			throw checkError;
		}
		return shot;
	} finally {
		page.off?.('pageerror', onPageError);
		page.off?.('console', onConsole);
	}
}

export type CapturedUiPartShot = {
	width: number;
	height: number;
	bytes: Buffer;
	sha256: string;
	fullPage?: { width: number; height: number; bytes: Buffer; sha256: string };
};

export async function captureUiPart(
	page: Page,
	part: string,
	fixture: boolean,
	mount?: Parameters<typeof verifyPageContent>[3],
	state = 'default',
	onViewport?: (vp: string) => void,
	allowEmpty = false,
	designSpecs?: ViewportDesignSpecs,
	reach?: UiStateReach
) {
	const sizes = UI_SCREENSHOT_VIEWPORTS.map(({ width, height }) => [width, height]);
	const shots: CapturedUiPartShot[] = [];
	const failures: Array<{ error: unknown; message: string }> = [];
	for (const size of sizes) {
		try {
			shots.push(
				await observe(page, part, size, { fixture, mount, state, allowEmpty, onViewport, designSpecs, reach })
			);
		} catch (error) {
			const attached =
				error && typeof error === 'object'
					? (error as { shot?: { width: number; height: number; bytes: Buffer; sha256: string } }).shot
					: undefined;
			if (attached) shots.push(attached);
			failures.push({
				error,
				message: error instanceof Error ? error.message : String(error)
			});
		}
	}
	if (failures.length === 1) {
		const single = failures[0].error;
		if (single && typeof single === 'object' && shots.length) {
			(single as { failedShots?: typeof shots }).failedShots = shots;
		}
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

/** Save captured screenshots from a failed render/eye check so operators can always inspect what failed. */
export function saveFailedUiPartShots(
	outDir: string,
	shots: readonly { width: number; height: number; bytes: Buffer; sha256: string }[],
	part: string,
	state = 'default'
): string[] {
	if (!shots.length) return [];
	const safe = (v: string) => v.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60) || 'part';
	const dir = join(outDir, 'failed-states', safe(part), safe(state));
	mkdirSync(dir, { recursive: true });
	const written: string[] = [];
	for (const shot of shots) {
		const file = join(dir, `${shot.width}.png`);
		writeFileSync(file, shot.bytes, { mode: 0o600 });
		written.push(file);
	}
	return written;
}

export type UiPartSaveProof = {
	target: string;
	part: string;
	planSha256?: string;
	codeSha256?: string;
	rowSha256?: string;
	state?: string;
	buildId?: string;
	projectId?: string;
	capturedAt?: string;
	capturedHost?: string;
};

export function saveUiPart(
	outDir: string,
	shots: Awaited<ReturnType<typeof captureUiPart>>,
	proof: UiPartSaveProof
) {
	// The eye adapter requires exactly part-XXXXXX. Label each verified set inside its folder.
	const dir = mkdtempSync(join(outDir, 'part-'));
	const capturedAt = proof.capturedAt ?? new Date().toISOString();
	const state = proof.state?.trim() || 'default';
	const targetKind = uiScreenshotTargetKind(proof.target);
	const screenshots = shots.map(({ bytes, fullPage, ...shot }) => {
		const path = join(dir, shot.width + '.png');
		writeFileSync(path, bytes, { flag: 'wx' });
		requireProof(hash(readFileSync(path)) === shot.sha256, 'Capture digest mismatch');
		let fullMeta: Record<string, unknown> = {};
		if (fullPage) {
			const fullPath = join(dir, shot.width + '-full.png');
			writeFileSync(fullPath, fullPage.bytes, { flag: 'wx' });
			requireProof(hash(readFileSync(fullPath)) === fullPage.sha256, 'Full-page capture digest mismatch');
			fullMeta = {
				fullPagePath: fullPath,
				fullPageSha256: fullPage.sha256,
				fullPageWidth: fullPage.width,
				fullPageHeight: fullPage.height
			};
		}
		const viewport = uiScreenshotViewportForSize(shot.width, shot.height);
		return {
			...shot,
			path,
			bytes: bytes.length,
			...fullMeta,
			targetKind,
			targetId: proof.part,
			target: proof.target,
			state,
			...(viewport ? { viewport } : {}),
			capturedAt,
			...(proof.capturedHost ? { capturedHost: proof.capturedHost } : {}),
			...(proof.buildId ? { buildId: proof.buildId } : {}),
			...(proof.projectId ? { projectId: proof.projectId } : {}),
			...(proof.codeSha256 ? { codeSha256: proof.codeSha256 } : {}),
			...(proof.planSha256 ? { planSha256: proof.planSha256 } : {})
		};
	});
	const label = basename(proof.target, '.svelte') + '.json';
	writeFileSync(join(dir, label), JSON.stringify({ ...proof, screenshots }, null, 2), {
		flag: 'wx'
	});
	return screenshots;
}
