import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RecurringTransactions } from '../../components/RecurringTransactions';
import { cobroVencido, daysUntilNextCharge, getNextCharge } from '../recurringCalculations';
import { toStableDateISO } from '../stableDate';
import { RecurringTransaction } from '../../types';

// fx.ts arrastra MSAL, que no carga fuera de un navegador.
vi.mock('../fx', () => ({
  useFxRates: () => ({}),
  projectRecurringToBase: (r: RecurringTransaction[]) => r,
}));

// `nextDate` se guarda a las 12:00Z, las 7:00 en Lima: comparado con la hora,
// el cobro de hoy ya parecia pasado toda la tarde.
const HUSO = process.env.TZ;
beforeAll(() => {
  process.env.TZ = 'America/Lima';
  vi.useFakeTimers();
});
beforeEach(() => { vi.setSystemTime(new Date(2027, 0, 2, 12)); });
afterAll(() => {
  vi.useRealTimers();
  if (HUSO === undefined) delete process.env.TZ;
  else process.env.TZ = HUSO;
});

const luz = (dia: string): RecurringTransaction => ({
  id: 'luz', type: 'expense', amount: 132.4, category: 'bills', description: 'Luz',
  frequency: 'monthly', nextDate: `${dia}T12:00:00.000Z`, isActive: true,
});

const nada = () => {};
const vista = (r: RecurringTransaction) =>
  renderToStaticMarkup(createElement(RecurringTransactions, {
    recurring: [r], currency: 'PEN', onAddRecurring: nada, onEditRecurring: nada,
    onDeleteRecurring: nada, onToggleActive: nada,
  })).replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('los dias hasta el cobro son dias de calendario', () => {
  it('dan lo mismo a cualquier hora', () => {
    for (const hora of [0, 6, 12, 23]) {
      vi.setSystemTime(new Date(2027, 0, 2, hora, 30));
      expect(daysUntilNextCharge(luz('2027-01-06'))).toBe(4);
    }
  });

  it('el cobro de hoy sigue siendo de hoy por la noche', () => {
    vi.setSystemTime(new Date(2027, 0, 2, 22));
    expect(daysUntilNextCharge(luz('2027-01-02'))).toBe(0);
    expect(toStableDateISO(getNextCharge(luz('2027-01-02')))).toBe('2027-01-02T12:00:00.000Z');
    // Es lo que decide si al abrir la app se guarda la fecha del mes siguiente.
    expect(cobroVencido(luz('2027-01-02'))).toBe(false);
  });

  it('el de ayer si pasa al mes siguiente', () => {
    expect(cobroVencido(luz('2027-01-01'))).toBe(true);
    expect(toStableDateISO(getNextCharge(luz('2027-01-01')))).toBe('2027-02-01T12:00:00.000Z');
  });

  it('en Recurrentes', () => {
    expect(vista(luz('2027-01-06'))).toContain('Próximo cobro: Luz en 4d');
    const hoy = vista(luz('2027-01-02'));
    expect(hoy).toContain('Próximo cobro: Luz hoy');
    expect(hoy).not.toContain('en hoy');
  });
});
