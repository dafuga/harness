// @harness-uid u_ofqeyc2lof
import type { z } from 'zod';
import type { assignmentSchema, checkpointReceiptSchema } from './protocol';

export type Assignment = z.infer<typeof assignmentSchema>;
export type CheckpointReceipt = z.infer<typeof checkpointReceiptSchema>;
