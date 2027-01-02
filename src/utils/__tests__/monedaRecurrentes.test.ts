import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RecurringTransactions } from '../../components/RecurringTransactions';
import { useRecurringFilters } from '../../hooks/useRecurringFilters';
import { proyectarABase } from '../fxTasas';
import { RecurringTransaction } from '../../types';

// fx.ts arrastra MSAL, que no carga fuera de un navegador.
vi.mock('../fx', async () => {
  const tasas = await import('../fxTasas');
  const rates = { PEN: 1, USD: 3.5, EUR: 4 };
  return {
    useFxRates: () => rates,
    projectRecurringToBase: (r: RecurringTransaction[]) => tasas.proyectarABase(r, 'PEN', rates),
  };
});

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 0, 2, 12));
});
afterAll(() => { vi.useRealTimers(); });

const fijo = (
  id: string, amount: number, dia: string, extra: Partial<RecurringTransaction> = {}
): RecurringTransaction => ({
  id, type: 'expense', amount, category: 'subscriptions', description: id,
  frequency: 'monthly', nextDate: `2027-01-${dia}T12:00:00.000Z`, isActive: true, ...extra,
});

const lista = [
  fijo('Netflix', 20, '05', {
    currency: 'USD', previousAmounts: [{ amount: 20, date: '2026-06-05' }],
  }),
  fijo('Alquiler', 1800, '08', { category: 'home' }),
  fijo('Spotify', 10, '12', { currency: 'USD', isActive: false }),
  fijo('Sueldo', 1000, '25', { currency: 'USD', type: 'income', category: 'salary' }),
];

const nada = () => {};
const vista = (recurring: RecurringTransaction[]) =>
  renderToStaticMarkup(createElement(RecurringTransactions, {
    recurring, currency: 'PEN', onAddRecurring: nada, onEditRecurring: nada,
    onDeleteRecurring: nada, onToggleActive: nada,
  })).replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('Recurrentes suma en la moneda del hogar', () => {
  it('en las cifras de arriba', () => {
    const t = vista(lista);
    expect(t).toMatch(/Ingresos recurrentes S\/ ?3,500\.00/);
    expect(t).toMatch(/Gastos recurrentes S\/ ?1,870\.00/);
    expect(t).toMatch(/Balance mensual S\/ ?1,630\.00/);
    expect(t).toMatch(/Ahorras S\/ ?35\.00\/mes/);
  });

  it('el proximo cobro se ve en su propia moneda', () => {
    expect(vista(lista)).toMatch(/Próximo cobro: Netflix en \d+d \(\$ ?20\.00\)/);
  });

  it('en el total del calendario', () => {
    expect(vista(lista)).toMatch(/\+S\/ ?3,500\.00 −S\/ ?1,870\.00/);
  });

  it('la salud compara ingresos y gastos convertidos, sin inventar subidas de precio', () => {
    // Con los dolares como soles los gastos (1,820) superaban a los ingresos (1,000).
    const soloSoles = proyectarABase(lista, 'PEN', { PEN: 1, USD: 3.5, EUR: 4 })
      .map(r => ({ ...r, previousAmounts: undefined }));
    const nota = (t: string) => t.match(/Salud de recurrentes (\d+)/)?.[1];
    expect(nota(vista(lista))).toBe(nota(vista(soloSoles)));
    expect(vista(lista)).not.toContain('subido de precio');
  });

  it('los posibles duplicados se ven en su moneda', () => {
    const t = vista([
      fijo('Netflix', 20, '05', { currency: 'USD' }),
      fijo('Netflix familiar', 70, '09'),
    ]);
    expect(t).toMatch(/Netflix \(\$ ?20\.00\) vs Netflix familiar \(S\/ ?70\.00\)/);
  });

  it('al ordenar por monto', () => {
    const dos = [fijo('dolares', 20, '05', { currency: 'USD' }), fijo('soles', 50, '08')];
    const enBase = proyectarABase(dos, 'PEN', { PEN: 1, USD: 3.5, EUR: 4 });
    const Orden = () => {
      const { filteredRecurring, sortBy, setSortBy } = useRecurringFilters(dos, enBase);
      if (sortBy !== 'amount') setSortBy('amount');
      return createElement('p', null, filteredRecurring.map(r => `${r.id} ${r.amount}`).join(','));
    };
    // Ordena por lo convertido (50 < 70) y devuelve los originales.
    expect(renderToStaticMarkup(createElement(Orden))).toBe('<p>soles 50,dolares 20</p>');
  });
});
