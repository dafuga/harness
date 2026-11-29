// @harness-uid u_k2msamt5dy
const cards = 'li.hb-card[data-needs]';
const details = 'dialog[open] [data-harness-component="board-detail"]';
const marked = (selector: string, question: string, marker: string) =>
	`[...document.querySelectorAll(${JSON.stringify(selector)})].find((element) =>
		element.querySelector(${JSON.stringify(question)})?.textContent.includes(${JSON.stringify(marker)}))`;
const detailWith = (marker: string) => marked(details, '.hh-ask-question', marker);
const choices = "[...detail.querySelectorAll('.hh-choices button.hh-choice')]";
const labelOf = "choice.querySelector('strong')?.textContent.trim()";

/** Open the matching Needs you card, then read its choices on the next poll. */
export function rowLabelsScript(marker: string): string {
	return `(() => {
		const detail = ${detailWith(marker)};
		if (detail) return ${choices}.map((choice) => ${labelOf});
		const card = ${marked(cards, '.hb-line', marker)};
		if (!card) return null;
		card.querySelector('button[id^="hh-ask-"]')?.click();
		return [];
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
