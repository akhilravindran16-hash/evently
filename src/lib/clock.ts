/** Current time in ms. Server components render per request, so reading the clock there is intended. */
export const nowMs = () => Date.now();
