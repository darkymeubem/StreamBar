const API_TOKEN = import.meta.env.VITE_API_TOKEN as string | undefined;

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> ?? {}),
    ...(API_TOKEN ? { Authorization: `Bearer ${API_TOKEN}` } : {}),
  };
  return fetch(path, { ...init, headers });
}
