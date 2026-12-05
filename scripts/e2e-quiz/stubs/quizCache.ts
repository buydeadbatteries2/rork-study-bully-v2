// Stand-in for the validation cache: always a miss, so every call reaches the AI.
export async function getCachedValidation(): Promise<null> {
  return null;
}
export async function setCachedValidation(): Promise<void> {}
