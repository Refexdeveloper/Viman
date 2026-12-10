import { existsSync } from 'fs';
import { join } from 'path';

export function integrationEnvPath(): string {
  const candidates = [
    join(__dirname, '../../../.env'),
    join(process.cwd(), '../../.env'),
    join(process.cwd(), '.env'),
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error('MISSING_ENV_FILE');
  return found;
}

export function quoteEnv(value: string): string {
  if (value.includes('\n') || value.includes('\r') || value.includes('\0')) {
    throw new Error('UNQUOTABLE');
  }
  if (value.includes('"') && value.includes("'")) throw new Error('UNQUOTABLE');
  if (value.includes("'")) return `"${value}"`;
  if (value.includes('"')) return `'${value}'`;
  return `"${value}"`;
}

function keyOf(line: string): string | null {
  const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
  return match ? match[1] : null;
}

export function renderEnv(original: string, updates: Map<string, string>): string {
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const lines = original.split(/\r?\n/);
  const pending = new Map(updates);
  const next = lines.map((line) => {
    const key = keyOf(line);
    if (!key || !pending.has(key)) return line;
    const value = pending.get(key) ?? '';
    pending.delete(key);
    return `${key}=${quoteEnv(value)}`;
  });
  for (const [key, value] of pending) {
    const row = `${key}=${quoteEnv(value)}`;
    if (next.length > 0 && next[next.length - 1] === '') next.splice(next.length - 1, 0, row);
    else next.push(row);
  }
  return next.join(newline);
}
