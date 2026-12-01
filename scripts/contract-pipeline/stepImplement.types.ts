// @harness-uid u_h2cj5iwl23
import type { HiddenTests } from './stepAcceptance';
import type { StepAsk } from './stepAsk';
import type { DependencyContext } from './stepContext.types';
import type { StepTaskOptions, StepTaskResult } from './stepTask';
import type { Judged } from './stepTester';

export interface Implemented {
	result: StepTaskResult;
	rounds: number;
	files: string[];
	/** The module's existing tests against the new code; the model never saw them or their result. */
	hidden?: HiddenTests;
	/** Who wrote the contract checks' tests: frozen ones proven on the existing code, or this model. */
	tests: 'shared tester' | 'frozen before implementation' | 'haiku';
	/** With the shared tester as judge: how many checks it decided, and which fell back or stayed open. */
	judged?: Judged;
	/** Contract checks with no frozen test: nothing decided them. */
	undecided: number;
	templates: string[];
	/** Put the withheld files back. Call it after the final check has run against the new code. */
	restore(): void;
}

/** What the writing of one unit works with, from the first file to the last repair round. */
export interface Work {
	options: StepTaskOptions;
	/** The withheld code files, in writing order. */
	files: string[];
	/** The withheld files' text, read only for their import lines. */
	originals: Map<string, string>;
	/** The files the withheld code imports, read before any file was taken away. */
	context: DependencyContext;
	ask: StepAsk;
	record(event: object): void;
	/** Put one written file in the checkout and keep a copy under `implemented/<unit>`. */
	write(file: string, text: string): void;
	/** The unit's folder under `implemented`. */
	saved: string;
}
