// Genera las plantillas CSV de cada modelo en docs/plantillas/.
// Ejecutar: node --experimental-transform-types backend/generate-import-templates.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

const here = import.meta.dirname;
const { IMPORT_MODELS, templateCsv } = await import(pathToFileURL(join(here, 'import-models.ts')));
const out = resolve(here, '..', 'docs', 'plantillas');
mkdirSync(out, { recursive: true });
const written = [];
for (const model of IMPORT_MODELS) {
  const file = join(out, `plantilla-${model.id}.csv`);
  writeFileSync(file, templateCsv(model), 'utf8');
  written.push(`plantilla-${model.id}.csv`);
}
console.log(JSON.stringify({ generadas: written }));
