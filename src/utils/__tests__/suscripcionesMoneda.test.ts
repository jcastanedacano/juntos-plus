import { describe, it, expect } from 'vitest';
import { detectSubscriptions, recurringToSubscription, getSubscriptionStats } from '../subscriptionDetector';
import { proyectarSuscripcionesABase, relativas } from '../fxTasas';
import { Transaction, RecurringTransaction, DetectedSubscription } from '../../types';

/**
 * Un cobro de US$ 118 aparecia como «S/ 118.00»: el detector sumaba el importe
 * sin mirar su moneda y la tarjeta lo pintaba con la del hogar.
 */

const hoy = new Date();
const fecha = (mesesAtras: number) => {
  const d = new Date(hoy.getFullYear(), hoy.getMonth() - mesesAtras, 15);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-15`;
};
const cobro = (id: string, mesesAtras: number, amount: number, currency?: Transaction['currency']): Transaction => ({
  id, type: 'expense', amount, category: 'subscriptions', description: 'CLAUDE.AI SUBSCRIPTION',
  date: fecha(mesesAtras), accountId: 'a1', ...(currency ? { currency } : {}),
});

const TASAS = relativas({ PEN: 1, USD: 3.5, EUR: 4 }, 'PEN');

describe('detectar suscripciones con moneda', () => {
  it('conserva la moneda en la que se cobra', () => {
    const subs = detectSubscriptions([1, 2, 3, 4].map(i => cobro('u' + i, i, 118, 'USD')));
    expect(subs).toHaveLength(1);
    expect(subs[0].currency).toBe('USD');
    expect(subs[0].estimatedAmount).toBe(118);
  });

  it('sin moneda propia no inventa una: es la del hogar', () => {
    const subs = detectSubscriptions([1, 2, 3].map(i => cobro('p' + i, i, 50)));
    expect(subs[0].currency).toBeUndefined();
  });

  it('dolares y soles del mismo comercio son series distintas, no un promedio', () => {
    const txs = [
      ...[1, 2, 3].map(i => cobro('u' + i, i, 118, 'USD')),
      ...[1, 2, 3].map(i => cobro('p' + i, i, 400)),
    ];
    const subs = detectSubscriptions(txs);
    expect(subs).toHaveLength(2);
    expect(subs.map(s => s.estimatedAmount).sort((a, b) => a - b)).toEqual([118, 400]);
    expect(new Set(subs.map(s => s.id)).size).toBe(2);
  });

  it('un recurrente declarado en dolares lo es tambien como suscripcion', () => {
    const r: RecurringTransaction = {
      id: 'r1', type: 'expense', amount: 118, category: 'subscriptions', description: 'Claude',
      frequency: 'monthly', nextDate: '2026-12-21', isActive: true, currency: 'USD',
    };
    expect(recurringToSubscription(r).currency).toBe('USD');
  });
});

describe('llevar suscripciones a la moneda del hogar', () => {
  const claude = (): DetectedSubscription => detectSubscriptions([1, 2, 3, 4].map(i => cobro('u' + i, i, 118, 'USD')))[0];

  it('convierte el importe y recuerda lo que de verdad se cobra', () => {
    const [s] = proyectarSuscripcionesABase([claude()], 'PEN', TASAS);
    expect(s.estimatedAmount).toBeCloseTo(413, 6);          // 118 x 3.5
    expect(s.currency).toBe('PEN');
    expect(s.original).toEqual({ currency: 'USD', amount: 118 });
  });

  it('convierte tambien el total de 12 meses', () => {
    const orig = claude();
    const [s] = proyectarSuscripcionesABase([orig], 'PEN', TASAS);
    expect(s.totalLast12Months).toBeCloseTo(orig.totalLast12Months * 3.5, 6);
  });

  it('con otra base, la tasa es la relativa a esa base', () => {
    const eur = relativas({ PEN: 1, USD: 3.5, EUR: 4 }, 'EUR');
    const [s] = proyectarSuscripcionesABase([claude()], 'EUR', eur);
    expect(s.estimatedAmount).toBeCloseTo(118 * 0.875, 6);
  });

  it('sin moneda propia o ya en la base, ni se copia', () => {
    const sinMoneda = detectSubscriptions([1, 2, 3].map(i => cobro('p' + i, i, 50)))[0];
    const enBase = { ...claude(), currency: 'PEN' as const };
    const salida = proyectarSuscripcionesABase([sinMoneda, enBase], 'PEN', TASAS);
    expect(salida[0]).toBe(sinMoneda);
    expect(salida[1]).toBe(enBase);
  });

  it('no muta el original', () => {
    const orig = claude();
    proyectarSuscripcionesABase([orig], 'PEN', TASAS);
    expect(orig.currency).toBe('USD');
    expect(orig.estimatedAmount).toBe(118);
  });

  it('el total mensual suma todo en la moneda del hogar', () => {
    const soles = detectSubscriptions([1, 2, 3].map(i => cobro('p' + i, i, 40)))[0];
    const proyectadas = proyectarSuscripcionesABase([claude(), soles], 'PEN', TASAS);
    expect(getSubscriptionStats(proyectadas).monthlyTotal).toBeCloseTo(413 + 40, 1);
    // Sin convertir era 158: la cifra enganosa.
    expect(getSubscriptionStats([claude(), soles]).monthlyTotal).toBeCloseTo(158, 1);
  });
});
