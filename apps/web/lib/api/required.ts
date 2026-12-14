export async function required<T>(result: Promise<T | null>): Promise<T> {
  const value = await result;
  if (value === null) throw new Error('The server returned an empty response.');
  return value;
}
