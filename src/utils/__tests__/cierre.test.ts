import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  aplicarCierres, idMeta, idNota, mesAnterior, mesSiguiente, metaDe, nombreDelMes,
  notaDe, resumenDelMes, tarjetaDelCierre,
} from '../cierre';
import { calculateMonthEndForecast } from '../calculations';
import { Cierre, Transaction } from '../../types';

const tx = (type: 'income' | 'expense', amount: number, date: string, category = 'food'): Transaction => ({
  id: `${date}-${type}-${amount}-${category}`, type, amount, date, category, description: 'x',
} as Transaction);

const nota = (mes: string, autor: 'me' | 'partner', mejorar: string): Cierre =>
  ({ id: idNota(mes, autor), mes, autor, mejorar, actualizado: '2027-01-01T00:00:00.000Z' });

const meta = (mes: string, monto: number): Cierre =>
  ({ id: idMeta(mes), mes, meta: monto, currency: 'PEN', actualizado: '2027-01-01T00:00:00.000Z' });

const movimientos = [
  tx('income', 5000, '2026-12-01', 'salary'),
  tx('expense', 1200, '2026-12-01', 'housing'),
  tx('expense', 800, '2026-12-15', 'food'),
  tx('expense', 100, '2026-12-31', 'food'),
  tx('expense', 300, '2026-12-20', 'health'),
  tx('expense', 50, '2026-12-21', 'other'),
  tx('expense', 2000, '2026-11-10', 'food'),
  tx('expense', 999, '2027-01-01', 'food'),
];

describe('meses', () => {
  it('cruza el año en las dos direcciones', () => {
    expect(mesAnterior('2027-01')).toBe('2026-12');
    expect(mesSiguiente('2026-12')).toBe('2027-01');
    expect(nombreDelMes('2026-12')).toBe('diciembre');
  });
});

describe('resumen del mes', () => {
  it('cuenta solo el mes pedido, del dia 1 al ultimo', () => {
    const r = resumenDelMes(movimientos, '2026-12');
    expect(r.ingresos).toBe(5000);
    expect(r.gastos).toBe(2450);
    expect(r.quedo).toBe(2550);
    expect(r.gastosMesAnterior).toBe(2000);
  });

  it('da las tres categorias mayores, sumadas y en orden', () => {
    expect(resumenDelMes(movimientos, '2026-12').mayores).toEqual([
      { categoria: 'housing', monto: 1200 },
      { categoria: 'food', monto: 900 },
      { categoria: 'health', monto: 300 },
    ]);
  });

  it('sin gastos el mes anterior no hay con que comparar', () => {
    expect(resumenDelMes(movimientos, '2026-11').gastosMesAnterior).toBeNull();
  });

  it('coincide con la cifra «el mes cerró en» del Dashboard', () => {
    const dashboard = calculateMonthEndForecast(movimientos, [], 'PEN', new Date(2026, 11, 15));
    expect(resumenDelMes(movimientos, '2026-12').quedo).toBe(dashboard.projectedMonthEndBalance);
  });
});

describe('lo que se guarda', () => {
  it('cada cambio reemplaza al de su id y no toca el resto', () => {
    const antes = [nota('2026-12', 'me', 'uno'), nota('2026-12', 'partner', 'dos')];
    const despues = aplicarCierres(antes, [nota('2026-12', 'me', 'tres')]);
    expect(notaDe(despues, '2026-12', 'me')).toBe('tres');
    expect(notaDe(despues, '2026-12', 'partner')).toBe('dos');
    expect(despues).toHaveLength(2);
  });

  it('una meta en cero equivale a no tener meta', () => {
    expect(metaDe([meta('2027-01', 0)], '2027-01')).toBeUndefined();
    expect(metaDe([meta('2027-01', 1200)], '2027-01')?.meta).toBe(1200);
  });
});

describe('tarjeta del cierre', () => {
  const hoy = new Date(2027, 0, 1);

  it('el dia 1 pide cerrar el mes pasado', () => {
    expect(tarjetaDelCierre([], movimientos, hoy, hoy, 'me'))
      .toEqual({ tipo: 'cerrar', mes: '2026-12', parejaYaEscribio: false });
  });

  it('avisa si la pareja ya escribio, sin dar por hecho lo mio', () => {
    const cierres = [nota('2026-12', 'partner', 'menos taxi')];
    expect(tarjetaDelCierre(cierres, movimientos, hoy, hoy, 'me'))
      .toEqual({ tipo: 'cerrar', mes: '2026-12', parejaYaEscribio: true });
    expect(tarjetaDelCierre(cierres, movimientos, hoy, hoy, 'partner')?.tipo).toBe('propositos');
  });

  it('ya escrito, durante el mes muestra los propositos', () => {
    const cierres = [nota('2026-12', 'me', 'cocinar mas')];
    expect(tarjetaDelCierre(cierres, movimientos, new Date(2027, 0, 25), new Date(2027, 0, 25), 'me'))
      .toEqual({ tipo: 'propositos', mes: '2026-12', mesEnCurso: '2027-01' });
  });

  it('en un mes pasado deja verlo', () => {
    expect(tarjetaDelCierre([], movimientos, hoy, new Date(2026, 10, 1), 'me'))
      .toEqual({ tipo: 'ver', mes: '2026-11', escrito: false });
  });

  it('sin nada que cerrar no molesta', () => {
    expect(tarjetaDelCierre([], [], hoy, hoy, 'me')).toBeNull();
    expect(tarjetaDelCierre([], movimientos, hoy, new Date(2025, 0, 1), 'me')).toBeNull();
    expect(tarjetaDelCierre([meta('2026-12', 100)], [], hoy, hoy, 'me')).toBeNull();
  });
});

describe('fusion en el servidor', () => {
  let dir = '';
  const DATA_DIR_ORIGINAL = process.env.DATA_DIR;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cierres-')); });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    if (DATA_DIR_ORIGINAL === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = DATA_DIR_ORIGINAL;
  });

  const servidor = () => {
    process.env.DATA_DIR = dir;
    const ruta = require.resolve('../../../server.cjs');
    delete require.cache[ruta];
    return require('../../../server.cjs');
  };

  it('guardar lo mio no borra lo de la otra persona', () => {
    const { fusionarCierres } = servidor();
    const r = fusionarCierres([nota('2026-12', 'partner', 'suyo')], [nota('2026-12', 'me', 'mio')], 'me');
    expect(notaDe(r, '2026-12', 'me')).toBe('mio');
    expect(notaDe(r, '2026-12', 'partner')).toBe('suyo');
  });

  it('nadie escribe la nota de la otra persona, la meta si', () => {
    const { fusionarCierres } = servidor();
    const r = fusionarCierres(
      [nota('2026-12', 'partner', 'suyo')],
      [nota('2026-12', 'partner', 'cambiado'), meta('2027-01', 1200)],
      'me',
    );
    expect(notaDe(r, '2026-12', 'partner')).toBe('suyo');
    expect(metaDe(r, '2027-01')?.meta).toBe(1200);
  });

  it('descarta lo que no tiene la forma esperada y recorta el texto', () => {
    const { fusionarCierres } = servidor();
    const r = fusionarCierres([], [
      { id: 'cualquier-cosa', mejorar: 'x' },
      { id: 'meta:2027-01', meta: -5 },
      { id: 'meta:2027-02', meta: 'mil' },
      { id: '2026-12:me', mejorar: 'a'.repeat(500), extra: 'no' },
      null,
    ], 'me');
    expect(r).toHaveLength(1);
    expect(r[0].mejorar).toHaveLength(280);
    expect(r[0]).not.toHaveProperty('extra');
  });

  it('el cambio de moneda del hogar sella tambien la meta sin moneda', () => {
    const { COLECCIONES_CON_MONEDA } = servidor();
    expect(COLECCIONES_CON_MONEDA).toContain('cierres');
  });
});
