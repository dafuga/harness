import type { FactoryJudgeRowVerdict, FactoryRowOutcome } from './factoryBuild.types';

export type Judged = { verdict: FactoryJudgeRowVerdict; output?: FactoryRowOutcome['value'] };
