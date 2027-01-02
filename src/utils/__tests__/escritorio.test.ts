import { describe, expect, it } from 'vitest';
import { RESTO, gastoPorCategoria, limiteDelMes, proximosPagos, serieMensual, ultimosMovimientos } from '../escritorio';
import { Budget, RecurringTransaction, Transaction } from '../../types';

const gasto = (id: string, amount: number, category: string, date: string): Transaction => ({
  id, type: 'expense', amount, category, description: id, date: `${date}T12:00:00.000Z`, accountId: 'default',
});

const recurrente = (id: string, nextDate: string, extra: Partial<RecurringTransaction> = {}): RecurringTransaction => ({
  id, type: 'expense', amount: 100, category: 'bills', description: id, frequency: 'monthly',
  nextDate: `${nextDate}T12:00:00.000Z`, isActive: true, ...extra,
});

const hoy = new Date(2027, 0, 2, 18, 30);

describe('proximosPagos', () => {
  it('incluye lo de hoy aunque ya haya pasado la hora y ordena por cercania', () => {
    const r = proximosPagos([recurrente('luz', '2027-01-05'), recurrente('alquiler', '2027-01-02')], hoy);
    expect(r.map(p => [p.id, p.enDias])).toEqual([['alquiler', 0], ['luz', 3]]);
  });

  it('adelanta una fecha vieja sin perder el dia 31', () => {
    const r = proximosPagos([recurrente('cuota', '2026-08-31')], new Date(2026, 11, 28), 7);
    expect(r.map(p => p.fecha.getDate())).toEqual([31]);
  });

  it('deja fuera ingresos, pausados y lo que cae despues', () => {
    const r = proximosPagos([
      recurrente('sueldo', '2027-01-03', { type: 'income' }),
      recurrente('pausado', '2027-01-03', { isActive: false }),
      recurrente('lejos', '2027-01-20'),
    ], hoy);
    expect(r).toEqual([]);
  });
});

describe('serieMensual', () => {
  it('suma cada mes por separado, del mas antiguo al mas nuevo', () => {
    const s = serieMensual([
      gasto('a', 10, 'food', '2026-12-31'),
      { ...gasto('b', 900, 'salary', '2027-01-01'), type: 'income' },
    ], hoy, 3);
    expect(s.map(m => [m.clave, m.ingresos, m.gastos])).toEqual([
      ['2026-11', 0, 0], ['2026-12', 0, 10], ['2027-01', 900, 0],
    ]);
  });
});

describe('gastoPorCategoria', () => {
  const filas = ['a', 'b', 'c', 'd'].map((c, i) => gasto(c, (i + 1) * 10, c, '2027-01-01'));

  it('junta lo que sobra y los porcentajes suman cien', () => {
    const r = gastoPorCategoria(filas, hoy, 2);
    expect(r.total).toBe(100);
    expect(r.porciones.map(p => [p.id, p.monto])).toEqual([['d', 40], ['c', 30], [RESTO, 30]]);
    expect(r.porciones.reduce((s, p) => s + p.pct, 0)).toBeCloseTo(100);
  });

  it('no junta una sola categoria en resto', () => {
    expect(gastoPorCategoria(filas, hoy, 3).porciones.map(p => p.id)).toEqual(['d', 'c', 'b', 'a']);
  });
});

describe('limiteDelMes', () => {
  it('solo cuenta contra el limite lo gastado en categorias con presupuesto', () => {
    const presupuestos = [{ id: '1', categoryId: 'food', amount: 500, spent: 0, period: 'monthly' }] as Budget[];
    const r = limiteDelMes(presupuestos, [
      gasto('a', 200, 'food', '2027-01-01'),
      gasto('b', 7000, 'home', '2027-01-01'),
      gasto('c', 50, 'food', '2026-12-31'),
    ], hoy);
    expect(r).toEqual({ limite: 500, gastado: 200, fuera: 7000, queda: 300, pct: 40 });
  });
});

describe('ultimosMovimientos', () => {
  it('dentro del mismo dia pone primero lo ultimo anotado', () => {
    const lista = [
      gasto('viejo', 1, 'food', '2026-12-30'),
      gasto('primero', 1, 'food', '2027-01-02'),
      gasto('segundo', 1, 'food', '2027-01-02'),
    ];
    expect(ultimosMovimientos(lista, 2).map(t => t.id)).toEqual(['segundo', 'primero']);
    expect(lista.map(t => t.id)).toEqual(['viejo', 'primero', 'segundo']);
  });
});
