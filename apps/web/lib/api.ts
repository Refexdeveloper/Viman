export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  const method = (init?.method ?? 'GET').toUpperCase();
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('X-Viman-Request', '1');
  }
  const ocr = path === '/public/ocr' || path === '/visitor-registrations/ocr';
  const timeoutMs = ocr ? 70_000 : 40_000;
  let response: Response;
  try {
    response = await fetch(`/backend${path}`, {
      ...init,
      headers,
      credentials: 'include',
      signal: init?.signal ?? AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new ApiError(408, ocr ? 'OCR took too long. Try again.' : 'The desk could not be reached.');
    }
    throw error;
  }
  const text = await response.text();
  let data: { message?: string } = {};
  if (text) {
    try {
      data = JSON.parse(text) as { message?: string };
    } catch {
      data = {};
    }
  }
  if (!response.ok) {
    throw new ApiError(response.status, data.message || 'Something went wrong.');
  }
  return data as T;
}
