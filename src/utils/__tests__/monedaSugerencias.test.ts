import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Dashboard } from '../../components/Dashboard';
import { Budget, RecurringTransaction, Transaction } from '../../types';

// getToken arrastra MSAL, que no carga fuera de un navegador.
vi.mock('../../auth/getToken', () => ({ tokenOpcional: async () => null }));

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 0, 15, 12));
  // Un dolar vale 4 soles, para que las cuentas salgan redondas.
  vi.stubGlobal('localStorage', {
    getItem: (clave: string) => clave === 'juntos:fxRates' ? JSON.stringify({ USD: 4, EUR: 5 }) : null,
    setItem: () => {}, removeItem: () => {},
  });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const nada = () => {};
const inicio = (datos: {
  transactions?: Transaction[]; recurring?: RecurringTransaction[]; budgets?: Budget[];
}) => {
  const html = renderToStaticMarkup(createElement(Dashboard, {
    transactions: [], ...datos, goals: [], accounts: [], currency: 'PEN',
    monthlyPlan: {} as never, onNavigate: nada, onNuevoMovimiento: nada,
    onRegistrarGasto: nada, onEditarMovimiento: nada, onNuevaMeta: nada,
  }));
  const ini = html.indexOf('Sugerencias para esta semana');
  expect(ini).toBeGreaterThan(-1);
  return html.slice(ini).replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
};

const comida = (date: string, amount: number, currency?: 'USD'): Transaction => ({
  id: date, type: 'expense', amount, category: 'food', description: 'Mercado',
  date, accountId: 'a1', ...(currency ? { currency } : {}),
});

const fijo = (
  id: string, amount: number, dia: string, extra: Partial<RecurringTransaction> = {}
): RecurringTransaction => ({
  id, type: 'expense', amount, category: 'subscriptions', description: id,
  frequency: 'monthly', nextDate: `2027-01-${dia}T12:00:00.000Z`, isActive: true,
  currency: 'USD', ...extra,
});

describe('las sugerencias del inicio cuentan en la moneda del hogar', () => {
  const mes = {
    transactions: [
      comida('2026-10-10', 100), comida('2026-11-10', 100), comida('2026-12-10', 100),
      comida('2027-01-05', 50, 'USD'),
    ],
    recurring: [
      fijo('Sueldo', 1000, '30', { type: 'income', category: 'salary' }),
      fijo('Nube', 25, '20'),
    ],
    budgets: [{
      id: 'p1', categoryId: 'food', amount: 100, spent: 0, period: 'monthly' as const,
      currency: 'USD' as const,
    }],
  };

  it('en el gasto inusual', () => {
    expect(inicio(mes)).toContain(
      'Llevas S/ 200 este mes, un 100% más que tu promedio de S/ 100.'
    );
  });

  it('en la proyeccion de cierre', () => {
    // Entran 4,000; van 200, faltan 100 de la nube y 107 al ritmo actual.
    expect(inicio(mes)).toContain('cerrarás el mes con +S/ 3593 de balance');
  });

  it('en el ritmo de gasto contra el presupuesto', () => {
    expect(inicio(mes)).toContain('A S/ 13/día, proyectas gastar S/ 413 (presupuesto: S/ 400).');
  });

  it('un cobro de US$ 19 no es un pago pequeño', () => {
    // 19 dolares son 76 soles. Contados como soles salian seis «pagos pequeños».
    const seis = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => fijo(id, 19, '20'));
    expect(inicio({ recurring: seis })).not.toContain('Gasto fantasma');
  });
});
