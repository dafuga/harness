export async function executeProjectPlaceAndSpeedIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input.place == null || input.speed == null) {
    throw Object.assign(new Error('Place and speed recording is unavailable'), { code: 'UNAVAILABLE' });
  }
  return { 'place and speed recording intent': { place: input.place, speed: input.speed } };
}