export function sanitizeEnvValue(value: string | null | undefined): string {
  const trimmedValue = value?.trim() ?? "";
  if (!trimmedValue) {
    return "";
  }

  return trimmedValue.replace(/^["']+|["']+$/g, "").trim();
}

export function normalizeUrlEnvValue(value: string | null | undefined): string {
  const sanitizedValue = sanitizeEnvValue(value);
  if (!sanitizedValue) {
    return "";
  }

  const valueWithProtocol = /^[a-z][a-z\d+\-.]*:\/\//i.test(sanitizedValue)
    ? sanitizedValue
    : sanitizedValue.startsWith("//")
      ? `https:${sanitizedValue}`
      : `https://${sanitizedValue}`;

  try {
    const parsedUrl = new URL(valueWithProtocol);
    const normalizedPath = parsedUrl.pathname.replace(/\/+$/, "");
    return `${parsedUrl.origin}${normalizedPath}`;
  } catch (error) {
    console.log("[Env] Failed to normalize URL env value:", sanitizedValue, error);
    return sanitizedValue.replace(/\/+$/, "");
  }
}
