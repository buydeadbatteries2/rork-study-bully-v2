// Stand-in for the app's session store: hands lib/aiGateway the test user's token.
export async function getSafeSession() {
  const token = (globalThis as { __E2E_TOKEN__?: string }).__E2E_TOKEN__ ?? "";
  return token ? { access_token: token } : null;
}
