// @harness-uid u_yo34lp5jui
import type { z } from 'zod';
import type { nativeInstallPlan } from './nativeInstallPlan';

export type NativeInstallPlan = z.infer<typeof nativeInstallPlan>;
export type NativeInstallTarget = NativeInstallPlan['targets'][number];

export interface NativeReadback {
	revision: string | null;
	signature?: string;
	tracker?: string | null;
	build?: string;
}

export interface NativeInstallReceipt {
	release: string;
	target: string;
	computer: string;
	kind: NativeInstallTarget['kind'];
	device?: string;
	owner: string;
	approval: string;
	artifact: string;
	signature: string;
	revision: string;
	rollback: string;
	previous: NativeReadback;
	trackerFloor: string | null;
	startedAt: string;
	leaseExpiresAt: string;
	status: 'activating' | 'installed' | 'unconfirmed';
	observedAt?: string;
	actual?: NativeReadback;
	interrupted?: { status: NativeInstallReceipt['status']; observed: NativeReadback };
}

export type NativeInstallCommand = (
	executable: string,
	args: string[],
	descriptor?: number
) => Promise<NativeInstallCommandResult>;

export interface NativeInstallCommandResult {
	stdout: string;
	stderr: string;
}

export interface NativeInstallEffects {
	/** Seconds an operator can wait for another activation before retrying. */
	waitSeconds?: number;
	read(): Promise<NativeReadback>;
	verify(previous: NativeReadback): Promise<void>;
	activate(descriptor: number): Promise<void>;
}
