import { URL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';

const url = 'https://www.paypal.com/myaccount/money/cards/new';
const executor = 'paypal-card-mb2';
const fields = Object.freeze(['card-number', 'expiry-month', 'expiry-year', 'security-code']);
const recipeDigest = createHash('sha256')
	.update(`v1|${executor}|${url}|fill-card|payment-details|cc-number,cc-exp,cc-csc|MM/YY|no-submit`)
	.digest('hex');

function requireSafe(condition) {
	if (!condition) throw new Error('Private card fill unavailable');
}

// Executed in the pinned document, both before requesting approval and at delivery.
// Do not follow selectors into frames, send keystrokes, click or dispatch a submit.
function inspectForm({ doc, original, pinned }, { destination, values }) {
	if (doc !== globalThis.document || doc.URL !== destination || doc.forms.length !== 1)
		return false;
	const form = doc.forms[0];
	if (
		form !== pinned ||
		form.method !== 'post' ||
		form.action !== destination ||
		doc.querySelector('iframe,frame,base')
	)
		return false;
	const inputs = Array.from(doc.querySelectorAll('input'));
	const names = ['cc-number', 'cc-exp', 'cc-csc'];
	if (
		inputs.length !== names.length ||
		!inputs.every(
			(input, i) =>
				input === original[i] &&
				input.form === form &&
				input.autocomplete === names[i] &&
				input.value === '' &&
				['text', 'tel', 'password'].includes(input.type) &&
				!input.matches(':disabled') &&
				!input.readOnly &&
				input.checkVisibility({ opacityProperty: true, visibilityProperty: true })
		)
	)
		return false;
	if (!values) return true;
	inputs.forEach((input, i) => {
		input.value = values[i];
	});
	return (
		doc.URL === destination &&
		inputs.every(
			(input, i) =>
				input.isConnected &&
				input.form === form &&
				input.value === values[i] &&
				input.validity.valid
		)
	);
}

function cardValues(bytes) {
	const data = JSON.parse(bytes.toString('utf8'));
	requireSafe(Array.isArray(data) && data.length === 4 && data.every((v) => typeof v === 'string'));
	const [number, month, year, code] = data;
	requireSafe(/^[0-9]{12,19}$/u.test(number) && /^(0[1-9]|1[0-2])$/u.test(month));
	requireSafe(/^20[0-9]{2}$/u.test(year) && /^[0-9]{3,4}$/u.test(code));
	requireSafe(Date.UTC(Number(year), Number(month), 1) > Date.now());
	return [number, month + '/' + year.slice(2), code];
}

function sameScope(scope, expected) {
	return (
		Object.keys(scope).length === Object.keys(expected).length &&
		Object.entries(expected).every(
			([key, value]) => JSON.stringify(scope[key]) === JSON.stringify(value)
		)
	);
}

// Operator-owned driver callbacks. Attach only a disposable, private context after gate recovery.
// No endpoint, selectors, credentials or feature switch come from the agent socket.
export function paypalCardDriver({ enabled = false } = {}) {
	let session;
	let verified = false;
	const cleanup = {
		async revokeInput() {
			// No viewer. The gate already drains the one native write before disposal.
		},
		async disposeForm() {
			if (!session) return;
			const current = session;
			current.spent = true;
			await current.context.close();
			requireSafe(current.page.isClosed());
			verified = current.matched === true;
			session = undefined;
		},
		async verifyResult() {
			const result = verified;
			verified = false;
			return result && !session;
		}
	};

	async function arm(page) {
		requireSafe(enabled === true && !session);
		verified = false;
		const context = page.context();
		const current = { page, context, spent: false, changed: false };
		session = current;
		try {
			page.on('framenavigated', () => {
				current.changed = true;
			});
			context.on('page', () => {
				current.changed = true;
			});
			requireSafe(page.url() === url && context.pages().length === 1 && page.frames().length === 1);
			await context.setOffline(true);
			await context.route('**/*', (route) => route.abort());
			current.doc = await page.evaluateHandle(() => ({
				doc: globalThis.document,
				pinned: globalThis.document.forms[0],
				original: Array.from(globalThis.document.querySelectorAll('input'))
			}));
			requireSafe(await current.doc.evaluate(inspectForm, { destination: url }));
			requireSafe(!current.changed && session === current);
			current.scope = Object.freeze({
				executor,
				origin: new URL(url).origin,
				tabId: randomUUID(),
				field: 'payment-details',
				fields,
				action: 'fill-card',
				recipeDigest
			});
		} catch {
			await cleanup.disposeForm();
			requireSafe(false);
		}
	}

	function reviewedField() {
		if (!session?.scope || session.changed || session.spent || session.page.url() !== url) return;
		return session.scope;
	}

	async function submitField(scope, plaintext, signal) {
		const current = session;
		let values;
		try {
			requireSafe(current && reviewedField());
			current.spent = true;
			requireSafe(sameScope(scope, current.scope));
			signal.throwIfAborted();
			values = cardValues(plaintext);
			const matched = await current.doc.evaluate(inspectForm, { destination: url, values });
			requireSafe(matched && !current.changed && current === session && !signal.aborted);
			current.matched = true;
		} catch {
			requireSafe(false);
		} finally {
			values?.fill('');
			plaintext.fill(0);
		}
	}
	return { arm, cleanup, reviewedField, submitField, reviewedRead: async () => 'private' };
}
