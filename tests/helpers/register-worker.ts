const [base, eventId, prefix, count] = process.argv.slice(2);
const results: { email: string; status: number }[] = [];

for (let index = 0; index < Number(count); index += 1) {
  const email = `${prefix}${index}@student.test`;
  const session = await fetch(`${base}/api/auth/csrf`);
  const cookie = session.headers.getSetCookie()[0].split(';')[0];
  const { token } = (await session.json()) as { token: string };
  const response = await fetch(`${base}/api/registrations`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': token },
    body: JSON.stringify({ eventId, fullName: `Student ${index}`, email }),
  });
  results.push({ email, status: response.status });
}
process.stdout.write(JSON.stringify(results));
