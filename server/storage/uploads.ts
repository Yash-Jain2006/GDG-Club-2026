import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { AppError } from '../errors.js';
import type { DataPaths } from './paths.js';

export const UPLOAD_KINDS = ['poster', 'team', 'gallery', 'planet', 'logo'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const PUBLIC_PATH_RE = /^\/uploads\/(poster|team|gallery|planet|logo)\/[0-9a-f-]+\.(png|jpg|webp)$/;

export async function saveUpload(
  paths: DataPaths,
  kind: UploadKind,
  buffer: Buffer,
): Promise<{ path: string; mime: string; bytes: number }> {
  if (buffer.length === 0) throw new AppError(400, 'EMPTY_FILE', 'The file is empty.');
  const detected = await fileTypeFromBuffer(buffer);
  const extension = detected ? EXTENSIONS[detected.mime] : undefined;
  if (!detected || !extension) {
    throw new AppError(415, 'UNSUPPORTED_FILE', 'Only PNG, JPEG and WebP images are accepted.');
  }
  const dir = path.join(paths.uploads, kind);
  await fs.mkdir(dir, { recursive: true, mode: 0o750 });
  const name = `${randomUUID()}.${extension}`;
  await fs.writeFile(path.join(dir, name), buffer, { flag: 'wx', mode: 0o640 });
  return { path: `/uploads/${kind}/${name}`, mime: detected.mime, bytes: buffer.length };
}

export async function removeUpload(paths: DataPaths, publicPath: string): Promise<boolean> {
  if (!PUBLIC_PATH_RE.test(publicPath)) return false;
  const uploadsRoot = path.resolve(paths.uploads);
  const target = path.resolve(uploadsRoot, publicPath.slice('/uploads/'.length));
  if (!target.startsWith(`${uploadsRoot}${path.sep}`)) return false;
  try {
    await fs.unlink(target);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw err;
  }
}
