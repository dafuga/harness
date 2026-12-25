// @harness-uid u_ny5loqjz5q
export interface WaveItem {
	id: string;
	/** Ids of the items this one needs. */
	dependsOn: readonly string[];
	/** Files or folders the item writes. A folder also covers everything in it. */
	writes?: readonly string[];
}

export interface PlanWavesSettings {
	maxItems: number;
	/** A need outside the list: refuse the plan, or take it as done in a partial build. */
	outside: 'refuse' | 'done';
}

export type WavePlan =
	| { ok: true; waves: string[][]; takenAsDone: { id: string; needs: string[] }[] }
	| {
			ok: false;
			reason: 'no-items' | 'duplicate-id' | 'unknown-dependency' | 'cycle' | 'too-many';
			ids: string[];
	  };
