// @harness-uid u_jdcvacd2pv
// @harness-uid u_macdict1np
import { exposeMacDictation } from '../../lib/development-tooling/speech-dictation/exposeMacDictation';

/** Exposes Mac speech dictation channels into the Electron preload global. */
export function initializeMacDictation(): void {
	exposeMacDictation();
}

initializeMacDictation();
