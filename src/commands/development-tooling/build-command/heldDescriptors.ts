// @harness-uid u_kw7hf3onif
import { closeSync, fstatSync, openSync } from 'node:fs';
import { devNull } from 'node:os';

/** A build opens few files at once: descriptor numbers above this are not looked at. */
const highest = 1024;

function isOpen(descriptor: number) {
	try {
		fstatSync(descriptor);
		return true;
	} catch {
		return false;
	}
}

const open = () => Array.from({ length: highest }, (_, number) => number).filter(isOpen);

/** Opens the null device on each of these numbers that is free; it takes the lowest free one. */
function hold(numbers: Set<number>) {
	const last = Math.max(-1, ...numbers);
	const spare: number[] = [];
	for (let at = -1; at < last; ) {
		at = openSync(devNull, 'r');
		if (!numbers.has(at)) spare.push(at);
	}
	spare.forEach((descriptor) => closeSync(descriptor));
}

/**
 * Bun (seen on 1.2.18) closes a closed browser's pipes a second time when it later collects the
 * browser's process. A child command started by then holds those numbers, so its output pipe or
 * the handle that reports its exit is closed under it ("EBADF: bad file descriptor, epoll_ctl",
 * no output, or no exit at all). Call while a browser runs, and call the result once it is closed:
 * every number then given back stays held on the null device, so the late close can only hit
 * that. All numbers open while it ran are looked at, since one freed just before the launch may
 * be a browser's pipe too. They are never released: whether the late close has happened cannot be
 * asked. Node does not do this and holds nothing.
 */
function browserDescriptors(): () => void {
	if (!('Bun' in globalThis)) return () => undefined;
	const lent = open();
	return () => hold(new Set(lent.filter((descriptor) => !isOpen(descriptor))));
}

/** Closes a Playwright browser while holding any freed descriptor numbers on the null device. */
export async function closeBrowser(browser: { close(): Promise<void> }): Promise<void> {
	const closed = browserDescriptors();
	try {
		await browser.close();
	} finally {
		closed();
	}
}
