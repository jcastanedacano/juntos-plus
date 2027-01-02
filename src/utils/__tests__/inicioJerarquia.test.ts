import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Dashboard } from '../../components/Dashboard';
import { RecurringTransaction } from '../../types';

// getToken arrastra MSAL, que no carga fuera de un navegador.
vi.mock('../../auth/getToken', () => ({ tokenOpcional: async () => null }));

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 0, 3, 12));
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const nada = () => {};
const inicio = (recurring: RecurringTransaction[]) => renderToStaticMarkup(createElement(Dashboard, {
  transactions: [], recurring, goals: [], accounts: [], currency: 'PEN',
  monthlyPlan: {} as never, onNavigate: nada, onNuevoMovimiento: nada,
  onRegistrarGasto: nada, onEditarMovimiento: nada, onNuevaMeta: nada,
}));

const alquiler: RecurringTransaction = {
  id: 'a', type: 'expense', amount: 1300, category: 'home', description: 'Alquiler',
  frequency: 'monthly', nextDate: '2027-01-10T12:00:00.000Z', isActive: true,
};

describe('la jerarquia del inicio', () => {
  it('lo urgente esta a la vista y el analisis se abre al pedirlo', () => {
    const html = inicio([alquiler]);
    expect(html).toContain('Faltan los ingresos de enero');
    expect(html).toContain('Ver cuentas, proyección y análisis');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('id="esc-cuentas"');
    expect(html).not.toContain('Salud Financiera');
  });

  it('sin nada que sugerir no ocupa sitio', () => {
    expect(inicio([])).not.toContain('Sugerencias para esta semana');
  });
});
