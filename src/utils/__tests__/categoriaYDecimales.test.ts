import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SubscriptionsView } from '../../components/subscriptions/SubscriptionsView';
import { SubscriptionCalendar } from '../../components/subscriptions/SubscriptionCalendar';
import { generateInsights } from '../insights';
import { recurringToSubscription } from '../subscriptionDetector';
import { RecurringTransaction, Transaction } from '../../types';

// getToken arrastra MSAL, que no carga fuera de un navegador.
vi.mock('../../auth/getToken', () => ({ tokenOpcional: async () => null }));

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 0, 2, 12));
  // Un cambio con decimales largos: US$ 15.99 son S/ 56.006574.
  vi.stubGlobal('localStorage', {
    getItem: (clave: string) => clave === 'juntos:fxRates' ? JSON.stringify({ USD: 3.5026, EUR: 4 }) : null,
    setItem: () => {}, removeItem: () => {},
  });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const netflix: RecurringTransaction = {
  id: 'n', type: 'expense', amount: 15.99, category: 'subscriptions', description: 'Netflix',
  frequency: 'monthly', nextDate: '2027-01-08T12:00:00.000Z', isActive: true, currency: 'USD',
};

const sinEtiquetas = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ');

const ocio = (date: string, amount: number): Transaction => ({
  id: date, type: 'expense', amount, category: 'entertainment', description: 'Cine',
  date, accountId: 'a1',
});

describe('las sugerencias nombran la categoria como el resto de la app', () => {
  const titulos = generateInsights(
    [ocio('2026-10-10', 100), ocio('2026-11-10', 100), ocio('2026-12-10', 150), ocio('2027-01-02', 300)],
    [], [], new Date(2027, 0, 2),
  ).map(i => i.title);

  it('en el gasto inusual', () => {
    expect(titulos).toContain('Gasto inusual en Ocio');
  });

  it('en la tendencia', () => {
    expect(titulos).toContain('Tendencia creciente: Ocio');
  });
});

describe('los importes convertidos salen con dos decimales', () => {
  it('en la lista del calendario', () => {
    const base = recurringToSubscription(netflix);
    const t = sinEtiquetas(renderToStaticMarkup(createElement(SubscriptionCalendar, {
      subscriptions: [{ ...base, estimatedAmount: 56.006574, currency: 'PEN' }], currency: 'PEN',
    })));
    expect(t).toMatch(/-S\/56\.01\b/);
  });

  it('en los proximos cobros de Suscripciones', () => {
    const t = sinEtiquetas(renderToStaticMarkup(createElement(SubscriptionsView, {
      transactions: [], recurring: [netflix], currency: 'PEN',
      dismissedIds: [], onDismissedChange: () => {}, onCreateRecurring: () => {},
    })));
    expect(t).toMatch(/-S\/56\.01\b/);
    expect(t).not.toContain('56.007');
  });
});
