// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { stageSession, mainStage, dataStage } from './designPlanProposal';
import type { modelPictures } from './designPlanPictures';

export type Session = ReturnType<typeof stageSession>;

export type Main = z.infer<typeof mainStage>;

export type Data = z.infer<typeof dataStage>;

export type Inputs = Awaited<ReturnType<typeof modelPictures>>;
