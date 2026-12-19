// @harness-uid u_azpn7vgv3q
import { isVaultClearance } from './factoryUiClearance';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { Page } from '@playwright/test';
import { mediaFacts } from '../../../utils/verification-evidence/mediaFacts';
import { verifyPageContent } from './factoryRunUiPageProof';
import { uiStage } from './factoryRunUiStage';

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
					return { part: node.getAttribute('data-part'), visible, meaningful, fits };
				});
			},
			fixture ? { part } : part
		)
	);
	return results.filter((result) => result.part === part);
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

async function observe(
	page: Page,
	part: string,
	[width, height]: number[],
	{
		fixture,
		mount,
		pageSlot
	}: { fixture: boolean; pageSlot: boolean; mount?: Parameters<typeof verifyPageContent>[3] }
) {
	await uiStage('viewport-' + width, () => page.setViewportSize({ width, height }));
	await uiStage('navigate-' + width, () =>
		page.goto(origin + '/', { waitUntil: 'load', timeout: 15000 })
	);
	const matches = await inspect(page, part, fixture, width);
	const expected = { part, visible: true, meaningful: true, fits: true };
	if (fixture && mount && isVaultClearance(part, mount.target)) {
		await verifyClearance(page, mount.props);
		expected.meaningful = false;
	}
	requireProof(isDeepStrictEqual(matches, [expected]), 'Invalid rendered part');
	if (mount) await verifyPageContent(page, part, width, mount);
	const bounds = pageSlot
		? await uiStage('slot-' + width, () => page.locator('[data-page-slot]').boundingBox())
		: undefined;
	requireProof(!pageSlot || bounds, 'Missing page slot');
	const bytes = await uiStage('screenshot-' + width, () =>
		page.screenshot({ type: 'png', timeout: 10000 })
	);
	const facts = mediaFacts(bytes, 'image/png');
	requireProof(isDeepStrictEqual(facts, { kind: 'image', width, height }), 'Invalid capture');
	return { width, height, bytes, sha256: hash(bytes), ...(bounds ? { bounds } : {}) };
}

export async function captureUiPart(
	page: Page,
	part: string,
	options: boolean | { fixture: boolean; pageSlot?: boolean },
	mount?: Parameters<typeof verifyPageContent>[3]
) {
	const { fixture, pageSlot = false } =
		typeof options === 'boolean' ? { fixture: options } : options;
	const sizes =
		fixture || pageSlot
			? [
					[1440, 900],
					[768, 1024],
					[390, 844]
				]
			: [
					[1440, 844],
					[390, 844]
				];
	const shots = [];
	for (const size of sizes)
		shots.push(await observe(page, part, size, { fixture, mount, pageSlot }));
	return shots;
}

export function saveUiPart(
	outDir: string,
	shots: Awaited<ReturnType<typeof captureUiPart>>,
	proof: { target: string; part: string }
) {
	// The eye adapter requires exactly part-XXXXXX. Label each verified set inside its folder.
	const dir = mkdtempSync(join(outDir, 'part-'));
	const screenshots = shots.map(({ bytes, ...shot }) => {
		const path = join(dir, shot.width + '.png');
		writeFileSync(path, bytes, { flag: 'wx' });
		requireProof(hash(readFileSync(path)) === shot.sha256, 'Capture digest mismatch');
		return { ...shot, path };
	});
	const label = basename(proof.target, '.svelte') + '.json';
	writeFileSync(join(dir, label), JSON.stringify({ ...proof, screenshots }, null, 2), {
		flag: 'wx'
	});
	return screenshots;
}
