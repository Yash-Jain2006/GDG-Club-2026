import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';

await rm(new URL('../.e2e-data', import.meta.url), { recursive: true, force: true });
const child = spawn(process.execPath, ['dist/server/server/index.js'], { stdio: 'inherit', env: process.env });
child.on('exit', (code) => process.exit(code ?? 0));
