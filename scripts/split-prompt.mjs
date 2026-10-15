import { readFile, writeFile, access } from 'node:fs/promises';

let fuente = 'docs/PROMPT_MAESTRO.md';
try {
  await access(fuente);
} catch {
  fuente = 'docs/promp.md';
}
const texto = (await readFile(fuente, 'utf8')).replace(/\r\n/g, '\n');
const secciones = new Map(
  [...texto.matchAll(/^### (\d+)\. .*\n[\s\S]*?(?=^### \d+\. |$(?![\s\S]))/gm)].map(
    (coincidencia) => [Number(coincidencia[1]), coincidencia[0]],
  ),
);
if (secciones.size !== 18) throw new Error('Se esperaban las secciones 0 a 17.');
await writeFile('AGENTS.md', [...secciones].filter(([n]) => n <= 8 || (n >= 10 && n <= 14)).map(([, s]) => s).join(''));
await writeFile('CLAUDE.md', '@AGENTS.md\n');
await writeFile('docs/MODELO_DATOS.md', secciones.get(9));
await writeFile('docs/TAREAS.md', secciones.get(15));
console.log('Instrucciones extraídas sin reescribir su contenido.');
