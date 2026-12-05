// @harness-uid u_k2msamt5dy
const cards = 'li.hb-card[data-needs]';
const details = 'dialog[open] [data-harness-component="board-detail"]';
const marked = (selector: string, question: string, marker: string) =>
	`[...document.querySelectorAll(${JSON.stringify(selector)})].find((element) =>
		element.querySelector(${JSON.stringify(question)})?.textContent.includes(${JSON.stringify(marker)}))`;
const detailWith = (marker: string) => marked(details, '.hh-ask-question', marker);
const choices = "[...detail.querySelectorAll('.hh-choices button.hh-choice')]";
const labelOf = "choice.querySelector('strong')?.textContent.trim()";
const tasksTab = '.hs-shell button[data-page="tasks"]:not([aria-current="page"])';

/** Open the matching Needs you card, then read its choices on the next poll. */
export function rowLabelsScript(marker: string): string {
	// The nonce is in the task title, which the board search indexes.
	const nonce = /^\[canary-([a-f\d]{6})-web\]$/u.exec(marker)?.[1] ?? '';
	return `(() => {
		const detail = ${detailWith(marker)};
		if (detail) return ${choices}.map((choice) => ${labelOf});
		if (!document.querySelector('.hb-board')) {
			const tasks = [...document.querySelectorAll(${JSON.stringify(tasksTab)})]
				.find((button) => button.getClientRects().length > 0);
			tasks?.click();
			return null;
		}
		const card = ${marked(cards, '.hb-line', marker)};
		if (card) {
			card.querySelector('button[id^="hh-ask-"]')?.click();
			return [];
		}
		const search = document.querySelector('.hb-board input[type="search"]');
		const nonce = ${JSON.stringify(nonce)};
		if (nonce && search && search.value !== nonce) {
			search.value = nonce;
			search.dispatchEvent(new Event('input', { bubbles: true }));
		}
		return null;
	})()`;
}

/** Press one option in the open detail for this exact ask. */
export function pressOptionScript(marker: string, label: string): string {
	return `(() => {
		const detail = ${detailWith(marker)};
		if (!detail) return false;
		const button = ${choices}.find((choice) => ${labelOf} === ${JSON.stringify(label)});
		if (!button || button.disabled) return false;
		button.click();
		return true;
	})()`;
}

/** One yes or no. The account itself never leaves the page. */
export const signedInScript = `fetch('/api/auth/status', { cache: 'no-store' }).then((reply) => reply.json()).then((status) => Boolean(status.actor))`;
