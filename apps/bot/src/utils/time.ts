export function nowIso(): string {
  return new Date().toISOString();
}

export function addMs(isoTimestamp: string, milliseconds: number): string {
  const timestamp = new Date(isoTimestamp).getTime();
  return new Date(timestamp + milliseconds).toISOString();
}

export function fromNowMs(milliseconds: number): string {
  return new Date(Date.now() + milliseconds).toISOString();
}
