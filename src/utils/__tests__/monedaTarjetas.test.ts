import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Dashboard } from '../../components/Dashboard';
import { getMonthExpenses } from '../../components/dashboard/TopSpendingCard';
import { HeatmapDay } from '../calculations';
import { Transaction } from '../../types';

// getToken arrastra MSAL, que no carga fuera de un navegador.
vi.mock('../../auth/getToken', () => ({ tokenOpcional: async () => null }));

// El calendario solo enseña importes al pasar el raton y el grafico de la
// proyeccion no se dibuja sin navegador: aqui los dos escriben lo que reciben.
vi.mock('../../components/CalendarHeatmap', () => ({
  CalendarHeatmap: ({ data }: { data: HeatmapDay[] }) =>
    createElement('p', null, `neto del dia 10: ${data.find(d => d.date === '2027-01-10')?.net}`),
}));
vi.mock('../../components/CashflowForecast', () => ({
  CashflowForecast: ({ transactions }: { transactions: Transaction[] }) =>
    createElement('p', null, `proyeccion: ${transactions.map(t => `${t.description} ${t.amount}`).join(', ')}`),
}));

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 0, 15, 12));
  // Un dolar vale 4 soles, para que las cuentas salgan redondas.
  vi.stubGlobal('localStorage', {
    // Las tarjetas que se prueban estan en «Más detalle», cerrado por defecto.
    getItem: (clave: string) => clave === 'juntos:fxRates' ? JSON.stringify({ USD: 4, EUR: 5 })
      : clave === 'juntos:inicioDetalle' ? 'abierto' : null,
    setItem: () => {}, removeItem: () => {},
  });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const gasto = (description: string, amount: number, currency?: 'USD'): Transaction => ({
  id: description, type: 'expense', amount, category: 'shopping', description,
  date: '2027-01-10', accountId: 'a1', ...(currency ? { currency } : {}),
});

// US$ 200 son S/ 800: el gasto grande del dia, aunque el numero sea menor que 300.
const movimientos = [gasto('Compra en soles', 300), gasto('Compra en dolares', 200, 'USD')];

const nada = () => {};
const inicio = () => renderToStaticMarkup(createElement(Dashboard, {
  transactions: movimientos, goals: [], accounts: [], currency: 'PEN',
  monthlyPlan: {} as never, onNavigate: nada, onNuevoMovimiento: nada,
  onRegistrarGasto: nada, onEditarMovimiento: nada, onNuevaMeta: nada,
})).replace(/<!-- -->/g, '');

describe('las tarjetas del inicio suman en la moneda del hogar', () => {
  it('la proyeccion elige el gasto mayor comparando en soles', () => {
    expect(inicio()).toContain('proyeccion: Compra en soles 300, Compra en dolares 800');
  });

  it('el calendario de actividad', () => {
    expect(inicio()).toContain('neto del dia 10: -1100');
  });

  it('los gastos de «Lo que mas pagas»', () => {
    const total = getMonthExpenses(movimientos, new Date(2027, 0, 15))
      .reduce((s, t) => s + t.amount, 0);
    expect(total).toBe(1100);
  });
});
