import { untrack } from 'svelte';
import { parseHomeScope } from '$reports/lib/projects-sessions/hub-home/homeScope';
import type { HomeScope } from '$reports/lib/projects-sessions/hub-home/homeScope.types';
import type { BrowserApi } from '../../utils/browserApi';

const key = 'harness.homeScope';
const unsavedKey = 'harness.homeScope.unsaved';
const path = '/api/hub-home/scope';

/** This device's copy of the choice. A browser that keeps nothing still works: it shows both. */
const copy = {
	read(): HomeScope {
		try {
			return parseHomeScope(localStorage.getItem(key));
		} catch {
			return 'both';
		}
	},
	/** Whether the Hub has not confirmed the copy yet. */
	unsaved(): boolean {
		try {
			return localStorage.getItem(unsavedKey) === '1';
		} catch {
			return false;
		}
	},
	write(scope: HomeScope, unsaved: boolean) {
		try {
			localStorage.setItem(key, scope);
			if (unsaved) localStorage.setItem(unsavedKey, '1');
			else localStorage.removeItem(unsavedKey);
		} catch {
			// The choice still holds for this page, and the Hub keeps it for the next one.
		}
	}
};

/** Whether the Hub kept the choice. A refusal and a lost connection are the same to the page. */
function send(api: BrowserApi, scope: HomeScope): Promise<boolean> {
	return api.send('POST', path, { scope }).then(
		() => true,
		() => false
	);
}

/**
 * The Work, Personal or Both choice of the signed-in account. The Hub keeps it, so it follows the
 * owner between pages and devices. The page paints from this device's copy before the Hub has
 * answered, shows a new choice at once, and keeps a choice the Hub could not save until it can.
 */
export function hubHomeScope(api: BrowserApi, stored: () => HomeScope | undefined) {
	let chosen = $state(copy.read());
	/** The Hub's last answer. A repeat of it is old news and never undoes a newer choice here. */
	let seen: HomeScope | undefined;
	let turn = 0;
	let saving = 0;
	/** One answer after a save may have left the Hub before the save arrived. */
	let settling = false;

	async function save(scope: HomeScope) {
		const mine = ++turn;
		saving++;
		const saved = await send(api, scope);
		saving--;
		// Only the newest choice settles what this device remembers.
		if (mine !== turn) return;
		copy.write(scope, !saved);
		settling = saved;
	}

	function follow(answer: HomeScope) {
		if (saving) return;
		if (copy.unsaved()) {
			// The Hub never heard the last choice made here, so it is sent again.
			if (answer === chosen) copy.write(chosen, false);
			else void save(chosen);
			return;
		}
		const early = settling && answer !== chosen;
		settling = false;
		if (early) return;
		const changed = answer !== seen;
		seen = answer;
		if (!changed || answer === chosen) return;
		chosen = answer;
		copy.write(answer, false);
	}

	$effect(() => {
		const answer = stored();
		if (answer) untrack(() => follow(answer));
	});

	return {
		get scope() {
			return chosen;
		},
		choose(scope: HomeScope) {
			if (scope === chosen) return;
			chosen = scope;
			copy.write(scope, true);
			void save(scope);
		}
	};
}
