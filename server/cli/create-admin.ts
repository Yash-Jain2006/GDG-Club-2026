import { parseArgs } from 'node:util';
import { adminCreateSchema } from '../../shared/schemas.js';
import { loadConfig } from '../config.js';
import { hashPassword } from '../services/password.js';
import { openDatabase } from '../storage/db.js';
import { ensureDataDirs, resolvePaths } from '../storage/paths.js';
import { ask, askHidden } from './prompt.js';

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    password: { type: 'string' },
    role: { type: 'string', default: 'admin' },
    update: { type: 'boolean', default: false },
  },
});

const config = loadConfig();
const paths = resolvePaths(config.dataDir);
await ensureDataDirs(paths);

const email = (values.email ?? (await ask('Email: '))).toLowerCase();
const name = values.name ?? (await ask('Name: '));
const password = values.password ?? (await askHidden('Password (at least 12 characters): '));
const input = adminCreateSchema.parse({ email, name, password, role: values.role });

const db = openDatabase(paths.db);
const existing = db.prepare('SELECT id FROM admins WHERE email = ?').get(input.email) as { id: number } | undefined;
const passwordHash = await hashPassword(input.password);

if (existing) {
  if (!values.update) {
    db.close();
    console.error(`An account with ${input.email} already exists. Pass --update to reset its password and role.`);
    process.exit(1);
  }
  db.prepare('UPDATE admins SET name = ?, password_hash = ?, role = ?, active = 1 WHERE id = ?').run(input.name, passwordHash, input.role, existing.id);
  db.prepare('DELETE FROM sessions WHERE admin_id = ?').run(existing.id);
  console.log(`Updated ${input.email} (${input.role}). Existing sessions were signed out.`);
} else {
  db.prepare('INSERT INTO admins (email, name, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(
    input.email,
    input.name,
    passwordHash,
    input.role,
    Date.now(),
  );
  console.log(`Created ${input.email} (${input.role}).`);
}
db.close();
