import { z } from 'zod';
import { slug } from '../../shared/schemas.js';
import { JsonStore } from '../../server/storage/jsonStore.js';

const [file, prefix, count] = process.argv.slice(2);
const schema = z.array(z.object({ id: slug, n: z.number() }));
const store = new JsonStore<{ id: string; n: number }>(file, schema, () => []);

for (let index = 0; index < Number(count); index += 1) {
  await store.write((items) => [...items, { id: `${prefix}-${index}`, n: index }]);
}
