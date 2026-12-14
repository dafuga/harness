// @harness-uid u_haukajqwwx
import { CanaryBrowserError } from './CanaryBrowserError';
import { openHiddenTarget } from './cdpConnection';
import { pressOptionScript, rowLabelsScript, signedInScript } from './hubRowScripts';
import type { CanaryWeb } from './canary.types';

const settleMs = 5000;
const settle = () => new Promise((resolve) => setTimeout(resolve, settleMs));

/**
 * The canary's own hidden target in the shared automation Chrome. It opens one windowless
 * target (`hidden: true`) and closes that target only; it reads no cookie or storage and never
 * closes the browser or pops up a visible window.
 */
export async function automationChromeTab(browser: string, hub: string): Promise<CanaryWeb> {
	const target = await openHiddenTarget(browser);
	try {
		await target.send('Page.navigate', { url: `${hub}/` });
		await settle();
		return hubPage(target, hub);
	} catch (error) {
		await target.close();
		throw error;
	}
}

function hubPage(target: Awaited<ReturnType<typeof openHiddenTarget>>, hub: string): CanaryWeb {
	async function evaluate<Value>(expression: string): Promise<Value> {
		const guarded = `location.origin === ${JSON.stringify(hub)} ? (${expression}) : Promise.reject('not on the Hub')`;
		const reply = await target.send('Runtime.evaluate', {
			expression: guarded,
			awaitPromise: true,
			returnByValue: true
		});
		if (reply.exceptionDetails) throw new CanaryBrowserError('the Hub page could not be read');
		return (reply.result as { value: Value }).value;
	}
	return {
		signedIn: () => evaluate<boolean>(signedInScript),
		row: (marker) => evaluate<string[] | null>(rowLabelsScript(marker)),
		press: (marker, label) => evaluate<boolean>(pressOptionScript(marker, label)),
		async reload() {
			await target.send('Page.reload');
			await settle();
		},
		close: () => target.close()
	};
}
