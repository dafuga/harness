import type { z } from 'zod';
import type { invokeSchema } from './callRowSchema';
import type { ModuleStandIn } from './standIns.types';

export type InvokeSpec = z.infer<typeof invokeSchema>;

export type CallShape = Pick<
	InvokeSpec,
	'file' | 'export' | 'construct' | 'method' | 'args' | 'await'
>;

export type FakeSpec = NonNullable<InvokeSpec['fakes']>[string];

export type FakeReply = NonNullable<FakeSpec['always']>;

export type ScriptedError = Extract<FakeReply, { throws: unknown }>['throws'];

export type ThenStep = NonNullable<InvokeSpec['then']>[number];

export type RequestSpec = NonNullable<InvokeSpec['request']>;

export type Observation = NonNullable<InvokeSpec['expect']['observe']>[number];

export type Json = z.infer<ReturnType<typeof z.json>>;

/** What the worker is asked to run: the checked spec with every file as an absolute path. */
export interface CallJob {
	token: string;
	spec: InvokeSpec;
	/** The unit's own loadable source files, searched for an error class named without a file. */
	classFiles: string[];
	/** Set when the row gives `pkgDir`: the modules are loaded through that package's Vite server. */
	vite?: { pkgDir: string; modules: ModuleStandIn[] };
}

export interface CallOutcome {
	verdict: 'proven' | 'refused' | 'contract-defect' | 'not-expressible';
	stage?: 'bind/setup' | 'action' | 'transcript' | 'assertion';
	reason: string;
}
