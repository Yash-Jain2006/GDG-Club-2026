import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import type { AppConfig } from '../config.js';
import type { DataPaths } from '../storage/paths.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  readonly mode: 'smtp' | 'outbox';
  send(message: MailMessage): Promise<void>;
}

export function createMailer(config: AppConfig, paths: DataPaths): Mailer {
  if (config.mail.mode === 'smtp') {
    const transport = nodemailer.createTransport({
      host: config.mail.host,
      port: config.mail.port,
      secure: config.mail.secure,
      auth: config.mail.user ? { user: config.mail.user, pass: config.mail.pass } : undefined,
    });
    return {
      mode: 'smtp',
      async send(message) {
        await transport.sendMail({ from: config.mail.from, ...message });
      },
    };
  }
  return {
    mode: 'outbox',
    async send(message) {
      const file = path.join(paths.outbox, `${Date.now()}-${randomUUID()}.json`);
      await fs.writeFile(file, `${JSON.stringify({ sentAt: new Date().toISOString(), ...message }, null, 2)}\n`, { mode: 0o640 });
    },
  };
}

export interface OutboxEntry extends MailMessage {
  id: string;
  sentAt: string;
}

export async function listOutbox(paths: DataPaths, limit = 50): Promise<OutboxEntry[]> {
  const names = (await fs.readdir(paths.outbox)).filter((name) => name.endsWith('.json')).sort().reverse().slice(0, limit);
  const entries: OutboxEntry[] = [];
  for (const name of names) {
    const parsed = JSON.parse(await fs.readFile(path.join(paths.outbox, name), 'utf8')) as Omit<OutboxEntry, 'id'>;
    entries.push({ id: name, ...parsed });
  }
  return entries;
}

export type RegistrationMailJob =
  | { kind: 'verify' | 'already' | 'promoted'; to: string; eventId: string; manageToken: string; verifyToken?: string }
  | { kind: 'lookup'; to: string; entries: { eventId: string; manageToken: string; verifyToken?: string }[] };

export type MailJob =
  | { kind: 'verify' | 'already' | 'promoted'; to: string; eventName: string; manageToken: string; verifyToken?: string }
  | { kind: 'lookup'; to: string; entries: { eventName: string; manageToken: string; verifyToken?: string }[] };

export function resolveMailJob(job: RegistrationMailJob, eventName: (eventId: string) => string): MailJob {
  if (job.kind === 'lookup') {
    return { kind: 'lookup', to: job.to, entries: job.entries.map((entry) => ({ ...entry, eventName: eventName(entry.eventId) })) };
  }
  return { ...job, eventName: eventName(job.eventId) };
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ESCAPES[character]);

function layout(title: string, body: string): string {
  return `<!doctype html><html><body style="margin:0;background:#05070d;color:#e8ecf5;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<p style="font-family:ui-monospace,Menlo,monospace;font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#9aa3b8;margin:0 0 16px">GDG on Campus</p>
<h1 style="font-size:22px;line-height:1.3;margin:0 0 16px">${escapeHtml(title)}</h1>
${body}
<p style="font-size:12px;color:#9aa3b8;margin-top:32px">Automated message. If you did not register, you can ignore it.</p>
</div></body></html>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:24px 0"><a href="${escapeHtml(href)}" style="display:inline-block;background:#fbbc04;color:#0e0f12;text-decoration:none;font-weight:700;padding:12px 18px;border:2px solid #0e0f12">${escapeHtml(label)}</a></p>`;
}

const paragraph = (text: string) => `<p style="font-size:15px;line-height:1.6;margin:0 0 12px">${escapeHtml(text)}</p>`;
const small = (text: string) => `<p style="font-size:13px;line-height:1.6;color:#9aa3b8;margin:0 0 8px">${escapeHtml(text)}</p>`;

export function renderMail(job: MailJob, publicUrl: string, holdHours: number): MailMessage {
  const passUrl = (token: string) => `${publicUrl}/pass/${encodeURIComponent(token)}`;
  const verifyUrl = (token: string) => `${publicUrl}/verify?token=${encodeURIComponent(token)}`;
  const hours = Math.max(1, Math.round(holdHours));

  if (job.kind === 'lookup') {
    const lines = job.entries.map((entry) => `${entry.eventName}: ${passUrl(entry.manageToken)}`);
    const confirm = job.entries.filter((entry) => entry.verifyToken);
    const body = [
      paragraph('Here are the registrations linked to your email.'),
      ...job.entries.map((entry) => `${paragraph(entry.eventName)}${button(passUrl(entry.manageToken), 'View pass')}`),
      ...confirm.map((entry) => small(`Confirm your email for ${entry.eventName}: ${verifyUrl(entry.verifyToken!)}`)),
    ].join('');
    return {
      to: job.to,
      subject: 'Your GDG on Campus passes',
      text: [`Here are your registrations:`, ...lines, ...confirm.map((entry) => `Confirm ${entry.eventName}: ${verifyUrl(entry.verifyToken!)}`)].join('\n\n'),
      html: layout('Your passes', body),
    };
  }

  const name = job.eventName;
  if (job.kind === 'verify') {
    return {
      to: job.to,
      subject: `Confirm your registration for ${name}`,
      text: [
        `You asked for a seat at ${name}. Confirm your email to keep it:`,
        verifyUrl(job.verifyToken!),
        `This link expires in ${hours} hours.`,
        `After confirming, your pass is here: ${passUrl(job.manageToken)}`,
      ].join('\n\n'),
      html: layout(
        `Confirm your seat for ${name}`,
        paragraph('You asked for a seat. Confirm your email to keep it.') +
          button(verifyUrl(job.verifyToken!), 'Confirm email') +
          small(`This link expires in ${hours} hours.`) +
          small(`Your pass page: ${passUrl(job.manageToken)}`),
      ),
    };
  }

  if (job.kind === 'already') {
    const confirmLine = job.verifyToken ? [`Your email is not confirmed yet: ${verifyUrl(job.verifyToken)}`] : [];
    return {
      to: job.to,
      subject: `You are already registered for ${name}`,
      text: [`You already have a registration for ${name}.`, `Manage it here: ${passUrl(job.manageToken)}`, ...confirmLine].join('\n\n'),
      html: layout(
        `You are already registered for ${name}`,
        paragraph('We kept your existing registration.') +
          button(passUrl(job.manageToken), 'View your pass') +
          (job.verifyToken ? small(`Your email is not confirmed yet: ${verifyUrl(job.verifyToken)}`) : ''),
      ),
    };
  }

  return {
    to: job.to,
    subject: `A spot opened up for ${name}`,
    text: [
      `You were on the waitlist for ${name} and a spot just opened.`,
      job.verifyToken ? `Confirm your email within ${hours} hours to keep it: ${verifyUrl(job.verifyToken)}` : `Your pass is ready: ${passUrl(job.manageToken)}`,
    ].join('\n\n'),
    html: layout(
      `You are in for ${name}`,
      paragraph('You were on the waitlist and a spot just opened.') +
        (job.verifyToken
          ? button(verifyUrl(job.verifyToken), 'Confirm email') + small(`Confirm within ${hours} hours to keep the seat.`)
          : button(passUrl(job.manageToken), 'View your pass')),
    ),
  };
}
