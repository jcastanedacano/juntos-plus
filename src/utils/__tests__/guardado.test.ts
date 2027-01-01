import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Levanta el servidor sobre un directorio desechable y le habla por HTTP: lo
 * que se prueba es lo que pasa cuando dos peticiones llegan a la vez.
 */
const VARIABLES = {
  SESSION_SECRET: 'secreto-solo-de-prueba',
  GOOGLE_CLIENT_ID: 'relleno-de-prueba',
  GOOGLE_CLIENT_SECRET: 'relleno-de-prueba',
};
const ANTES = { ...process.env };

let dir = '';
let servidor: any;
let base = '';
let cabeceras: Record<string, string> = {};
let archivo = '';

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guardado-'));
  Object.assign(process.env, VARIABLES, { DATA_DIR: dir });
  fs.writeFileSync(path.join(dir, 'hogares.json'), JSON.stringify({
    usuarios: { 'uno-sub': 'h1' },
    hogares: { h1: { nombre: 'Prueba', origen: 'alta', creador: 'uno-sub' } },
    correos: { 'uno@prueba.com': 'uno-sub' },
  }));
  fs.mkdirSync(path.join(dir, 'hogares', 'h1'), { recursive: true });
  archivo = path.join(dir, 'hogares', 'h1', 'data.json');
  fs.writeFileSync(archivo, JSON.stringify({ transactions: [], recurring: [], currency: 'PEN' }));

  for (const m of ['../../../googleAuth.cjs', '../../../server.cjs']) delete require.cache[require.resolve(m)];
  const { app } = require('../../../server.cjs');
  const { firmarSesion, COOKIE_SESION } = require('../../../googleAuth.cjs');
  cabeceras = {
    'Content-Type': 'application/json',
    Cookie: `${COOKIE_SESION}=${firmarSesion({ sub: 'uno-sub', email: 'uno@prueba.com' })}`,
  };
  await new Promise<void>(listo => { servidor = app.listen(0, '127.0.0.1', listo); });
  base = `http://127.0.0.1:${servidor.address().port}/api`;
}, 60_000);

afterAll(() => {
  servidor?.close();
  fs.rmSync(dir, { recursive: true, force: true });
  for (const k of [...Object.keys(VARIABLES), 'DATA_DIR']) {
    if (ANTES[k] === undefined) delete process.env[k];
    else process.env[k] = ANTES[k];
  }
});

const guardar = (coleccion: string, datos: unknown) =>
  fetch(`${base}/data/${coleccion}`, { method: 'POST', headers: cabeceras, body: JSON.stringify(datos) });

describe('guardado de data.json', () => {
  it('dos colecciones guardadas a la vez quedan las dos', async () => {
    for (let i = 0; i < 15; i++) {
      const respuestas = await Promise.all([
        guardar('transactions', [{ id: `t${i}` }]),
        guardar('recurring', [{ id: `r${i}` }]),
      ]);
      expect(respuestas.map(r => r.status)).toEqual([200, 200]);
      const escrito = JSON.parse(fs.readFileSync(archivo, 'utf8'));
      expect(escrito.transactions).toEqual([{ id: `t${i}` }]);
      expect(escrito.recurring).toEqual([{ id: `r${i}` }]);
    }
  }, 60_000);

  it('un archivo ilegible no se sustituye por uno vacio', async () => {
    const aMedias = '{"transactions":[{"id":"1"';
    fs.writeFileSync(archivo, aMedias);
    const r = await fetch(`${base}/data`, { headers: cabeceras });
    expect(r.status).toBe(500);
    expect(fs.readFileSync(archivo, 'utf8')).toBe(aMedias);
  }, 30_000);
});
