export async function executeChiefCheck(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const required = ['pickup-intent', 'owner-time', 'chief-status', 'fence-status'];
  for (const key of required) {
    if (!(key in input) || input[key] === null || input[key] === undefined) {
      const error = new Error(`Missing required input: ${key}`) as Error & { code: string };
      error.code = 'INVALID_RECEIPT';
      throw error;
    }
  }

  const intent = input['pickup-intent'];
  const time = input['owner-time'];
  const chief = input['chief-status'];
  const fence = input['fence-status'];
  const record = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const intentRecord = record(intent);
  const timeRecord = record(time);
  const chiefRecord = record(chief);
  const fenceRecord = record(fence);
  const timeValue = typeof time === 'string' ? time : timeRecord.localTime ?? timeRecord.time ?? timeRecord.datetime;
  let hour: number | undefined;
  if (typeof timeValue === 'string') {
    const match = timeValue.match(/(?:T|^|\s)(\d{1,2}):(\d{2})/);
    if (match) hour = Number(match[1]);
  } else if (typeof timeRecord.hour === 'number') hour = timeRecord.hour;
  const night = timeRecord.isNight === true || timeRecord.is_night === true || (hour !== undefined && (hour >= 22 || hour < 8));
  const chiefValue = typeof chief === 'string' ? chief : chiefRecord.status;
  const unavailable = typeof chiefValue === 'string' && ['away', 'paused', 'unavailable'].includes(chiefValue.toLowerCase());
  const fenceValue = typeof fence === 'string' ? fence.toLowerCase() : '';
  const owner = intentRecord.owner ?? intentRecord.ownerId ?? intentRecord.owner_id;
  const fenceOwner = fenceRecord.owner ?? fenceRecord.ownerId ?? fenceRecord.owner_id ?? fenceRecord.heldBy;
  const fenced = ['held-by-another', 'held_by_another', 'foreign', 'occupied'].includes(fenceValue) || fenceRecord.heldByAnother === true || fenceRecord.held_by_another === true || (fenceOwner != null && owner != null && fenceOwner !== owner);
  const reason = night ? 'night' : unavailable ? 'chief-unavailable' : fenced ? 'fence-held' : undefined;
  const result = reason ? { status: 'held', reason } : { status: 'checked', answer: chiefRecord.answer ?? intentRecord.answer ?? null };
  return { 'answer-or-held-status': result };
}