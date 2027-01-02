// Los primeros dias del mes, sin ingresos anotados todavia: la app no puede
// decir que todo va bien ni que se gasto de mas.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FranjaAvisos, SaldoCard, PulsoCard } from '../../components/escritorio/Cabecera';
import { InsightsRow } from '../../components/dashboard/InsightsRow';
import { MobileHomeView } from '../../components/mobile/MobileHomeView';
import { generateInsights } from '../insights';
import { calculateDisponibleReal, calculateMonthEndForecast, calculateStatistics } from '../calculations';
import { Budget, RecurringTransaction, Transaction } from '../../types';

// getToken arrastra MSAL, que no carga fuera de un navegador.
vi.mock('../../auth/getToken', () => ({ tokenOpcional: async () => null }));
// El nombre de cada quien sale del hogar; aqui no hay ninguno.
vi.mock('../userIdentity', async (original) => ({
  ...(await original<typeof import('../userIdentity')>()),
  useMyOwnerRole: () => 'me',
}));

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

const alquiler: RecurringTransaction = {
  id: 'a', type: 'expense', amount: 1300, category: 'home', description: 'Alquiler',
  frequency: 'monthly', nextDate: '2027-01-10T12:00:00.000Z', isActive: true,
};
const presupuesto: Budget = { id: 'b', categoryId: 'food', amount: 900, period: 'monthly' } as Budget;

const disponible = (txs: Transaction[] = []) => calculateDisponibleReal([alquiler], [], txs, HOY, HOY);
const sinEtiquetas = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const nada = () => {};

const ingreso = (amount: number): Transaction => ({
  id: 'i', type: 'income', amount, category: 'salary', description: 'Sueldo',
  date: '2027-01-02', accountId: 'a1',
});

describe('sugerencias', () => {
  it('sin ingresos avisa que faltan, y es lo primero', () => {
    const lista = generateInsights([], [alquiler], [presupuesto], HOY, disponible());
    expect(lista[0].title).toBe('Faltan los ingresos de enero');
    expect(lista[0].description).toContain('S/ 1300');
    expect(lista.some(i => i.severity === 'success')).toBe(false);
  });

  it('en rojo no felicita y lo dice primero', () => {
    const txs = [ingreso(1000)];
    const lista = generateInsights(txs, [alquiler], [presupuesto], HOY, disponible(txs));
    expect(lista[0]).toMatchObject({ title: 'Gastos por encima de lo disponible', severity: 'danger' });
    expect(lista.some(i => i.severity === 'success')).toBe(false);
  });

  it('la lista vacia no promete que todo va en orden', () => {
    const t = sinEtiquetas(renderToStaticMarkup(createElement(InsightsRow, {
      transactions: [], recurring: [], budgets: [], selectedMonth: HOY,
    })));
    expect(t).toContain('Sin sugerencias por ahora.');
    expect(t).not.toContain('todo va en orden');
  });
});

describe('escritorio', () => {
  const franja = () => sinEtiquetas(renderToStaticMarkup(createElement(FranjaAvisos, {
    proximos: [], disponible: disponible(), balanceDelMes: 0, sinMovimientos: true,
    mes: HOY, moneda: 'PEN', onVerRecurrentes: nada,
  })));

  it('la franja dice que faltan ingresos, no que se pasaron', () => {
    expect(franja()).toContain('Faltan los ingresos de enero: S/ 1,300.00 por cubrir');
    expect(franja()).not.toContain('por encima');
  });

  it('la franja no muestra un balance en cero como si fuera un dato', () => {
    expect(franja()).toContain('Sin movimientos en enero todavía');
    expect(franja()).not.toContain('+S/ 0.00');
  });

  it('la tarjeta principal no habla de sobregasto', () => {
    const t = sinEtiquetas(renderToStaticMarkup(createElement(SaldoCard, {
      disponible: disponible(),
      pronostico: calculateMonthEndForecast([], [alquiler], 'PEN', HOY),
      cuentas: [], moneda: 'PEN', mes: HOY,
      onGasto: nada, onIngreso: nada, onVerCuentas: nada,
    })));
    expect(t).toContain('Disponible real · faltan los ingresos');
    expect(t).not.toContain('Sobregasto');
    expect(t).not.toContain('A este ritmo');
  });

  it('el pulso no celebra que los gastos bajaron 100%', () => {
    const anterior = calculateStatistics([{ ...ingreso(500), type: 'expense', date: '2026-12-10' }], new Date(2026, 11, 15));
    const t = sinEtiquetas(renderToStaticMarkup(createElement(PulsoCard, {
      actual: calculateStatistics([], HOY), anterior, movimientos: [], moneda: 'PEN', mes: HOY,
    })));
    expect(t).toContain('aún sin movimientos');
    expect(t).not.toContain('100.0%');
  });
});

describe('celular', () => {
  it('dice que faltan ingresos en vez de «sin margen»', () => {
    const t = sinEtiquetas(renderToStaticMarkup(createElement(MobileHomeView, {
      transactions: [], recurring: [alquiler], goals: [], currency: 'PEN', section: 'resumen',
      onSectionChange: nada, onNavigate: nada, onGoSubscriptions: nada, onAssignAuthors: nada,
    })));
    expect(t).toContain('faltan los ingresos de enero');
    expect(t).not.toContain('sin margen');
  });
});
