import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SubscriptionsView } from '../../components/subscriptions/SubscriptionsView';
import { estadosDe } from '../estadoSuscripcion';
import { recurringToSubscription } from '../subscriptionDetector';
import { RecurringTransaction } from '../../types';

// getToken arrastra MSAL, que no carga fuera de un navegador.
vi.mock('../../auth/getToken', () => ({ tokenOpcional: async () => null }));

const HOY = new Date(2027, 0, 3, 12);

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(HOY);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const rec = (description: string, nextDate: string, extra: Partial<RecurringTransaction> = {}): RecurringTransaction => ({
  id: description, type: 'expense', amount: 50, category: 'subscriptions', description,
  frequency: 'monthly', nextDate: `${nextDate}T12:00:00.000Z`, isActive: true, ...extra,
});

const pronto = rec('Netflix', '2027-01-08');
const lejos = rec('Gimnasio', '2027-01-25');
const subio = rec('Internet', '2027-01-25', { previousAmounts: [{ amount: 40, date: '2026-11-01' }] as never });

describe('en que situacion esta cada suscripcion', () => {
  const de = (r: RecurringTransaction) => estadosDe(recurringToSubscription(r), HOY);

  it('proxima si toca en la semana, nada si falta mas', () => {
    expect(de(pronto)).toEqual(['proxima']);
    expect(de(lejos)).toEqual([]);
  });

  it('vencida si la fecha ya paso, y entonces no es proxima', () => {
    expect(de(rec('Luz', '2027-01-01'))).toEqual(['vencida']);
  });

  it('avisa del precio nuevo', () => {
    expect(de(subio)).toEqual(['precio']);
  });

  it('lo supuesto y lo repetido se revisan', () => {
    const supuesta = { ...recurringToSubscription(lejos), isConfirmed: false, confidence: 'medium' as const };
    expect(estadosDe(supuesta, HOY)).toEqual(['revisar']);
    const sub = recurringToSubscription(lejos);
    expect(estadosDe(sub, HOY, new Set([sub.id]))).toEqual(['revisar']);
  });

  it('la vista cuenta cada estado y marca las tarjetas', () => {
    const t = renderToStaticMarkup(createElement(SubscriptionsView, {
      transactions: [], recurring: [pronto, lejos, subio], currency: 'PEN',
      dismissedIds: [], onDismissedChange: () => {}, onCreateRecurring: () => {},
    })).replace(/<!-- -->/g, '');
    for (const filtro of ['Activas (3)', 'Próximos 7 días (1)', 'Vencidos (0)', 'Cambió el precio (1)', 'Por revisar (0)']) {
      expect(t).toContain(`>${filtro}</button>`);
    }
    expect(t).toContain('>Pago próximo</span>');
    expect(t).toContain('>Subió de precio</span>');
  });
});
