// Stand-in for the consent store: the synthetic test user has agreed.
export class AiConsentRequiredError extends Error {
  constructor() {
    super("AI processing needs your permission.");
    this.name = "AiConsentRequiredError";
  }
}
export async function hasAiConsent(): Promise<boolean> {
  return (globalThis as { __E2E_CONSENT__?: boolean }).__E2E_CONSENT__ ?? true;
}
