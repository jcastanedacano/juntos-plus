import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { esMesCerrado } from '../calculations';
import { generateInsights } from '../insights';
import { Transaction, Budget } from '../../types';

const gasto = (date: string, amount: number): Transaction => ({
  id: `${date}-${amount}`,
  type: 'expense',
  amount,
  category: 'food',
  description: 'prueba',
  accountId: 'a1',
  date,
});

const presupuesto: Budget = { id: 'b1', categoryId: 'food', amount: 500, spent: 0, period: 'monthly' };

// Tres meses de referencia bajos y un septiembre y un diciembre altos.
const movimientos = [
  gasto('2026-06-05', 100), gasto('2026-07-05', 100), gasto('2026-08-05', 100),
  gasto('2026-09-05', 900),
  gasto('2026-10-05', 100), gasto('2026-11-05', 100),
  gasto('2026-12-05', 900),
];

describe('mes cerrado', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 12));
  });
  afterEach(() => vi.useRealTimers());

  it('solo cuenta como cerrado un mes anterior al de hoy', () => {
    expect(esMesCerrado(new Date(2026, 10, 30))).toBe(true);
    expect(esMesCerrado(new Date(2025, 11, 20))).toBe(true);
    expect(esMesCerrado(new Date(2026, 11, 1))).toBe(false);
    expect(esMesCerrado(new Date(2027, 0, 1))).toBe(false);
  });

  it('en un mes cerrado no proyecta ni reparte dias que ya pasaron', () => {
    const sugerencias = generateInsights(movimientos, [], [presupuesto], new Date(2026, 8, 15));
    const tipos = sugerencias.map(s => s.type);

    expect(tipos).not.toContain('month_forecast');
    expect(tipos).not.toContain('spending_pace');
    expect(tipos).not.toContain('daily_budget');

    const inusual = sugerencias.find(s => s.type === 'unusual_spending');
    expect(inusual?.description).toContain('Gastaste S/ 900 ese mes');
  });

  it('el mes en curso sigue proyectando', () => {
    const sugerencias = generateInsights(movimientos, [], [presupuesto], new Date(2026, 11, 20));
    const tipos = sugerencias.map(s => s.type);

    expect(tipos).toContain('month_forecast');
    expect(tipos).toContain('spending_pace');

    const inusual = sugerencias.find(s => s.type === 'unusual_spending');
    expect(inusual?.description).toContain('Llevas S/ 900 este mes');
  });
});
