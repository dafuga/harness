import { electronWatch } from '../../../../output/built-factories/TestFactory/steps/prepare-env/electron-guard/watch';

/** Adapter: the host service ticks the TestFactory safety net, which throttles itself to 30 s. */
export function electronGuard(): () => Promise<void> {
	const tick = electronWatch();
	return async () => {
		for (const line of await tick()) console.log(line);
	};
}
