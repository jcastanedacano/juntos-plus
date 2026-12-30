import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { esMesCerrado, calculateCashflowForecast, etiquetaEje } from '../calculations';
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

  it('la grafica de un mes cerrado arranca en el saldo anterior y no proyecta', () => {
    const conDiaUno = [...movimientos, gasto('2026-09-01', 500)];
    const puntos = calculateCashflowForecast(conDiaUno, [], new Date(2026, 8, 15));

    expect(puntos[0].date).toBe('2026-08-31');
    expect(puntos[1].date).toBe('2026-09-01');
    expect(puntos[puntos.length - 1].date).toBe('2026-09-30');
    expect(puntos.some(p => p.isForecast)).toBe(false);
    expect(puntos.reduce((s, p) => s + p.dayNet, 0)).toBe(-1400);
    // Arrastra lo gastado hasta agosto, y lo del dia 1 se ve como caida.
    expect(puntos[0].cumulative).toBe(-300);
    expect(puntos[1].cumulative).toBe(-800);
  });

  it('la del mes en curso proyecta y no cuenta dos veces su primer dia', () => {
    const conPrimerDia = [...movimientos, gasto('2026-11-20', 50)];
    const puntos = calculateCashflowForecast(conPrimerDia, [], new Date(2026, 11, 20));

    expect(puntos[0].date).toBe('2026-11-20');
    expect(puntos.filter(p => p.isForecast)).toHaveLength(60);
    // 100+100+100+900+100+100 hasta el 19 de noviembre, mas los 50 del dia 20.
    expect(puntos[0].cumulative).toBe(-1450);
  });

  it('el eje no repite etiquetas cuando el mes se movio poco', () => {
    expect([-6400, -6200, -6000, -5800, -5600].map(etiquetaEje)).toEqual(['-6.4k', '-6.2k', '-6k', '-5.8k', '-5.6k']);
    expect([0, 250, 20000].map(etiquetaEje)).toEqual(['0', '250', '20k']);
  });
});
