const IST = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60_000;

export function formatDate(date?: string): string {
  if (!date) return '';
  const parts = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: IST }).formatToParts(
    new Date(`${date}T12:00:00+05:30`),
  );
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('weekday')}, ${part('day')} ${part('month')} ${part('year')}`;
}

export function formatTime(time?: string): string {
  if (!time) return '';
  const [rawHours, minutes] = time.split(':');
  const hours = Number(rawHours);
  const suffix = hours >= 12 ? 'PM' : 'AM';
  return `${hours % 12 === 0 ? 12 : hours % 12}:${minutes} ${suffix}`;
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: IST });
  const time = date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: IST }).toUpperCase();
  return `${day}, ${time} IST`;
}

export function formatTimeRange(start?: string, end?: string): string {
  if (!start) return '';
  return end ? `${formatTime(start)} to ${formatTime(end)}` : formatTime(start);
}

export interface Countdown {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  done: boolean;
}

export function countdownTo(target: string, now: number): Countdown {
  const remaining = Math.max(0, Date.parse(target) - now);
  const seconds = Math.floor(remaining / 1000);
  return {
    days: Math.floor(seconds / 86400),
    hours: Math.floor((seconds % 86400) / 3600),
    minutes: Math.floor((seconds % 3600) / 60),
    seconds: seconds % 60,
    done: remaining === 0,
  };
}

export function toLocalInput(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return shifted.toISOString().slice(0, 16);
}

export function fromLocalInput(value: string): string {
  if (!value) return '';
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(value);
  return match ? `${match[1]}T${match[2]}:00+05:30` : '';
}

export function pad(value: number): string {
  return String(value).padStart(2, '0');
}
