/** What to tell the user. Browsers report a failed connection as a TypeError in English. */
export const errorText = (err: unknown): string =>
  err instanceof TypeError || !(err instanceof Error)
    ? '連不上 Google，請確認網路後再試。'
    : err.message;
