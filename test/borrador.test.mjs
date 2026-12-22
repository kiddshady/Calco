/* La story a medio armar, en el disco: qué queda y qué se borra. */
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'calco-borrador-'));
process.env.CALCO_DATA = DIR;
const b = createRequire(import.meta.url)('../src/borrador.cjs');

let pass = 0; let fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log(`  ok   ${n}`); } else { fail++; console.log(`  FALLA ${n} ${x}`); } };
const falla = (p) => p.then(() => false, () => true);
const hay = () => fs.existsSync(b.DIR) ? fs.readdirSync(b.DIR).sort().join() : '';
const escena = (...imagenes) => ({ capas: imagenes.map((bmp) => ({ bmp })), imagenes });

console.log('\nEl borrador');
ok('sin nada guardado, null', await b.leer() === null);
await b.imagen('a-1', new Uint8Array([1, 2, 3]));
await b.imagen('a-2', new Uint8Array([4]));
await b.guardar(escena('a-1', 'a-2'));
const r = await b.leer();
ok('vuelve la escena con los bytes de cada imagen', r.imagenes.length === 2 && [...r.imagenes[0].bytes].join() === '1,2,3', JSON.stringify(r));
await b.guardar(escena('a-2'));
ok('la imagen que ya no se usa se borra, y la otra queda', hay() === 'a-2.img,escena.json', hay());
ok('un id con ruta se rechaza', await falla(b.imagen('../afuera', new Uint8Array([1]))));
ok('una imagen vacía se rechaza', await falla(b.imagen('a-3', new Uint8Array())));
ok('una escena sin capas se rechaza, y la de antes sigue', await falla(b.guardar({})) && hay() === 'a-2.img,escena.json', hay());

await b.leer(); await b.leer();
ok('si se cayó dos veces al abrirla, no se insiste', await falla(b.leer()));
const donde = await b.apartar();
ok('se aparta entera, sin borrarla', fs.existsSync(path.join(DIR, donde, 'escena.json')) && fs.existsSync(path.join(DIR, donde, 'a-2.img')) && await b.leer() === null);

await b.imagen('b-1', new Uint8Array([1]));
await b.guardar(escena('b-1'));
await b.leer(); await b.firme(); await b.leer(); await b.firme();
ok('abierta bien, la cuenta vuelve a cero', !(await falla(b.leer())));
fs.rmSync(path.join(b.DIR, 'b-1.img'));
ok('si falta una imagen, avisa en vez de abrirla a medias', await falla(b.leer()));
await b.borrar();
ok('borrar no deja nada', !fs.existsSync(b.DIR));

fs.rmSync(DIR, { recursive: true, force: true });
console.log(`\n${pass} ok · ${fail} fallas`);
process.exit(fail ? 1 : 0);
