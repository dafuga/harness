// @harness-uid u_k2msamt5dy
/**
 * Page expressions against the Tasks board. A Tracker ask is a card in its "Needs you" column,
 * and its options are in the panel the card opens. Both are found by the ask's question.
 */
const detailWith = (marker: string) =>
	`[...document.querySelectorAll('.hb-detail')].find((panel) => panel.querySelector('.hh-ask-question')?.textContent.includes(${JSON.stringify(marker)}))`;
const cardWith = (marker: string) =>
	`[...document.querySelectorAll('#hb-column-needs .hb-card')].find((card) => card.querySelector('.hb-question')?.textContent.includes(${JSON.stringify(marker)}))`;
const choices = "[...detail.querySelectorAll('.hh-choices .hh-choice')]";
const labelOf = "choice.querySelector('strong')?.textContent.trim()";
/** A long column draws only the cards in view, and the newest ask is last. */
const towardsNewest = `if (!document.querySelector('#hb-column-needs')) document.querySelector('.hs-nav-item[data-page="tasks"]')?.click(); else document.querySelector('#hb-column-needs .hb-cards > li:last-child')?.scrollIntoView({ block: 'end' });`;

/**
 * One step towards the ask's options: open Tasks, then the card, then read the panel. The labels,
 * an empty list while the panel shows none, or null while there is no such card.
 */
export function rowLabelsScript(marker: string): string {
	return `(() => { const detail = ${detailWith(marker)}; if (detail) return ${choices}.map((choice) => ${labelOf}); const card = ${cardWith(marker)}; if (card) { card.querySelector('.hb-open')?.click(); return []; } ${towardsNewest} return null; })()`;
}

/** Press one option in the ask's open panel. False when it is missing or disabled. */
export function pressOptionScript(marker: string, label: string): string {
	return `(() => { const detail = ${detailWith(marker)}; if (!detail) return false; const button = ${choices}.find((choice) => ${labelOf} === ${JSON.stringify(label)}); if (!button || button.disabled) return false; button.click(); return true; })()`;
}

/** One yes or no. The account itself never leaves the page. */
export const signedInScript = `fetch('/api/auth/status', { cache: 'no-store' }).then((reply) => reply.json()).then((status) => Boolean(status.actor))`;
