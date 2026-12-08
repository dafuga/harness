// @harness-uid u_orfabjtvsq
import { closeSync, fstatSync, openSync, readdirSync } from 'node:fs';
import type { Browser } from '@playwright/test';

/** The pipes Playwright gives a Chromium beside its output: Bun closes each a second time. */
const pipes = 2;

/** The descriptor numbers this process has open. */
const openNumbers = () => new Set(readdirSync('/dev/fd').map(Number));

/**
 * Close a browser this CLI launched and keep what Bun does next away from live descriptors.
 * Bun (seen in 1.2.18) closes the two pipe descriptors of a finished Chromium a second time when
 * it collects the child: mostly at the next collection, one time in forty up to minutes later.
 * Left alone, the numbers have been given out again by then: in a part's review they were the
 * poll descriptor of the model relay and one of the reviewer's pipes, and the answer stopped
 * arriving (#1363). So the numbers the close freed are taken by placeholders at once, and a
 * collection is asked for. When both second closes have landed on placeholders, the others are
 * closed; if not, they stay for the life of the process and take the close when it comes. Node
 * closes the pipes once: nothing more is done there.
 */
export async function closeChromium(browser: Pick<Browser, 'close'>): Promise<void> {
	const before = process.versions.bun ? openNumbers() : undefined;
	try {
		await browser.close();
	} finally {
		if (before) {
			const after = openNumbers();
			settle(hold([...before].filter((descriptor) => !after.has(descriptor))));
		}
	}
}

/**
 * Placeholders on exactly the freed numbers: read-only descriptors of this runtime's own file.
 * The lowest free number is given out first, so opening until the highest one is passed meets
 * each of them; what was opened on another number is closed again.
 */
function hold(freed: number[]): number[] {
	const [held, spare]: number[][] = [[], []];
	const top = Math.max(-1, ...freed);
	try {
		for (let at = -1; at < top; ) {
			at = openSync(process.execPath, 'r');
			(freed.includes(at) ? held : spare).push(at);
		}
	} catch {
		/* Out of descriptors: what is held still covers the lowest numbers. */
	}
	for (const descriptor of spare) closeSync(descriptor);
	return held;
}

/**
 * Collect, and count the placeholders a second close landed on: such a number is no longer the
 * placeholder's and may be another's by now, so it is never touched again.
 */
function settle(held: number[]): void {
	if (!held.length) return;
	const own = fstatSync(held[0]);
	const isOurs = (descriptor: number) => {
		try {
			const seen = fstatSync(descriptor);
			return seen.dev === own.dev && seen.ino === own.ino;
		} catch {
			return false;
		}
	};
	Bun.gc(true);
	const left = held.filter(isOurs);
	if (held.length - left.length >= pipes) for (const descriptor of left) closeSync(descriptor);
}
