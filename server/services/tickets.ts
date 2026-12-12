import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode(length: number): string {
  const bytes = randomBytes(length);
  let code = '';
  for (let index = 0; index < length; index += 1) code += ALPHABET[bytes[index] % ALPHABET.length];
  return code;
}

function signature(secret: string, code: string): string {
  return createHmac('sha256', secret).update(code).digest('base64url').slice(0, 20);
}

export function ticketPayload(secret: string, code: string): string {
  return `TV1.${code}.${signature(secret, code)}`;
}

export function parseTicketPayload(secret: string, input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith('TV1.')) return /^[A-Z0-9]{10,32}$/i.test(trimmed) ? trimmed.toUpperCase() : null;
  const parts = trimmed.split('.');
  if (parts.length !== 3) return null;
  const [, code, provided] = parts;
  const expected = signature(secret, code);
  if (provided.length !== expected.length || !timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) return null;
  return code;
}

export function qrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 320,
    color: { dark: '#0e0f12', light: '#ffffff' },
  });
}
