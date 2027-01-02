import { describe, it, expect, vi } from 'vitest';
import { calculateCashflowForecast, calculateDisponibleReal, calculateRule503020 } from '../calculations';
import { getTopSubscriptions } from '../../components/dashboard/TopSpendingCard';
import { calcularResumenMes, resumenFijos } from '../homeMobile';
import { generateInsights } from '../insights';
import { advanceOnePeriod, findMatchingRecurring } from '../matchRecurring';
import { aplicarMetaEmergencia, gastoRecurrenteMensual } from '../fondoEmergencia';
import {
  alternarPausa, calculateRecurringHealthScore, getMonthlyTotals, savingsIfPaused, sigueVigente,
} from '../recurringCalculations';
import { collectSubscriptions, getSubscriptionStats } from '../subscriptionDetector';
import { RecurringTransaction, SavingsGoal, Transaction } from '../../types';

// La tarjeta convierte monedas con `fx`, que arrastra el inicio de sesion. Aqui
// todo va en soles, asi que no hay nada que convertir.
vi.mock('../fx', () => ({
  projectRecurringToBase: <T>(lista: T) => lista,
  projectSubscriptionsToBase: <T>(lista: T) => lista,
}));

// 2 de enero de 2027: quedan 29 dias.
const HOY = new Date(2027, 0, 2, 12);

let n = 0;
const gasto = (date: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${++n}`, type: 'expense', amount, category: 'food', description: 'x',
  date, accountId: 'a1', ...extra,
});
const ingreso = (date: string, amount: number, category = 'salary'): Transaction =>
  gasto(date, amount, { type: 'income', category });

const rec = (
  id: string, type: 'income' | 'expense', amount: number, dia: string,
  extra: Partial<RecurringTransaction> = {}
): RecurringTransaction => ({
  id, type, amount, category: type === 'income' ? 'salary' : 'home', description: id,
  frequency: 'monthly', nextDate: `${dia}T12:00:00.000Z`, isActive: true, ...extra,
});

const sueldo = rec('Sueldo', 'income', 8400, '2027-01-28');
const alquiler = rec('Alquiler', 'expense', 1800, '2027-01-05');

const meta = (targetAmount: number, currentAmount: number, deadline: string): SavingsGoal => ({
  id: 'g1', name: 'Viaje', targetAmount, currentAmount, deadline, startDate: '2026-01-01', isActive: true,
  icon: 'x', color: '#000',
});

const libre = (
  recurring: RecurringTransaction[], tx: Transaction[] = [], hoy = HOY, goals: SavingsGoal[] = []
) => calculateDisponibleReal(recurring, goals, tx, hoy, hoy).disponibleAjustado;

/** Lo que hace App al registrar un pago: enlazar y, si es por adelantado, pausar. */
function registrar(recurring: RecurringTransaction[], tx: Transaction) {
  const match = findMatchingRecurring(tx, recurring);
  if (!match) throw new Error('no enlazo con ningun recurrente');
  const siguiente = advanceOnePeriod(match.recurring).toISOString();
  return {
    tx: { ...tx, sourceRecurringId: match.recurring.id },
    recurring: recurring.map(r =>
      r.id === match.recurring.id && match.isUpcoming
        ? { ...r, isActive: false, nextDate: siguiente, pausedUntil: siguiente }
        : r
    ),
  };
}

describe('la cifra unica de «Libre»', () => {
  const recurring = [sueldo, alquiler, rec('Luz', 'expense', 200, '2027-01-12')];
  const goals = [meta(3500, 1450, '2027-06-30')]; // 2050 en 5 meses = 410
  const tx = [ingreso('2027-01-01', 4200), gasto('2027-01-02', 245.6)];

  it('ingresos menos fijos, metas y gastado', () => {
    const d = calculateDisponibleReal(recurring, goals, tx, HOY, HOY);
    expect(d.totalIngresos).toBe(8400);
    expect(d.comprometido).toBe(2000);
    expect(d.ahorroMetas).toBe(410);
    expect(d.variableEjecutado).toBe(245.6);
    expect(d.disponibleAjustado).toBe(5744.4);
    expect(d.diasRestantes).toBe(29);
  });

  it('el celular, el escritorio y la sugerencia dan lo mismo', () => {
    const d = calculateDisponibleReal(recurring, goals, tx, HOY, HOY);
    const movil = calcularResumenMes(tx, recurring, HOY, goals);
    expect(movil.libre).toBe(d.disponibleAjustado);
    expect(movil.ritmoSostenible).toBeCloseTo(d.disponiblePorDia, 2);

    const sugerencia = generateInsights(tx, recurring, [], new Date(), {
      ...d, diasRestantes: 29,
    }).find(s => s.type === 'daily_budget');
    expect(sugerencia?.description).toBe('Te quedan S/ 5744 para 29 días → S/ 198 por día.');
    expect(sugerencia?.value).toBe(d.disponiblePorDia);
  });
});

describe('ingresos anotados a mano', () => {
  it('un sueldo anotado no se suma encima del sueldo fijo', () => {
    expect(libre([sueldo], [ingreso('2027-01-01', 4200)])).toBe(8400);
    expect(libre([sueldo], [ingreso('2027-01-01', 4200), ingreso('2027-01-15', 4200)])).toBe(8400);
  });

  it('si lo anotado supera lo previsto, vale lo anotado', () => {
    expect(libre([sueldo], [ingreso('2027-01-01', 9100)])).toBe(9100);
  });

  it('un extra de otra categoria si suma', () => {
    const d = calculateDisponibleReal([sueldo], [], [ingreso('2027-01-01', 600, 'freelance')], HOY, HOY);
    expect(d.ingresosEsperados).toBe(8400);
    expect(d.ingresosExtra).toBe(600);
    expect(d.disponibleAjustado).toBe(9000);
  });
});

describe('fijos pagados antes o despues de su fecha', () => {
  const recurring = [sueldo, alquiler];

  it('pagar antes de la fecha no lo borra de la cuenta', () => {
    const r = registrar(recurring, gasto('2027-01-02', 1800, { description: 'Alquiler', category: 'home' }));
    expect(r.recurring[1].isActive).toBe(false);
    expect(libre(recurring)).toBe(6600);
    expect(libre(r.recurring, [r.tx])).toBe(6600);
  });

  it('pagar antes de la fecha tampoco encoge el fondo de emergencia', () => {
    const fondo: SavingsGoal = {
      ...meta(0, 6000, '2028-01-15'), tipo: 'emergencia', mesesCobertura: 6,
    };
    const conFondo = (lista: RecurringTransaction[], tx: Transaction[] = []) =>
      libre(lista, tx, HOY, aplicarMetaEmergencia(
        [fondo], gastoRecurrenteMensual(lista), 'PEN', { PEN: 1, USD: 3.5, EUR: 4 }
      ));
    const r = registrar(recurring, gasto('2027-01-02', 1800, { description: 'Alquiler', category: 'home' }));
    expect(conFondo(recurring)).toBe(6200); // 6600 - (10800 - 6000) / 12
    expect(conFondo(r.recurring, [r.tx])).toBe(6200);
  });

  it('se descuenta lo que de verdad se pago', () => {
    const r = registrar(recurring, gasto('2027-01-02', 1750, { description: 'Alquiler', category: 'home' }));
    expect(libre(r.recurring, [r.tx])).toBe(6650);
  });

  it('cobrar el sueldo antes de la fecha no lo borra', () => {
    const hoy = new Date(2027, 0, 20, 12);
    const r = registrar(recurring, { ...ingreso('2027-01-20', 8400), description: 'Sueldo' });
    expect(r.recurring[0].isActive).toBe(false);
    expect(libre(r.recurring, [r.tx], hoy)).toBe(6600);
  });

  it('adelantar el del mes siguiente no lo cobra dos veces este mes', () => {
    const enero = gasto('2027-01-05', 1800, { sourceRecurringId: 'Alquiler' });
    const febrero = gasto('2027-01-28', 1800, { sourceRecurringId: 'Alquiler' });
    const pausado = rec('Alquiler', 'expense', 1800, '2027-03-05', {
      isActive: false, pausedUntil: '2027-03-05T12:00:00.000Z',
    });
    const todo = [sueldo, pausado];
    expect(libre(todo, [enero, febrero], new Date(2027, 0, 29, 12))).toBe(6600);
    expect(libre(todo, [enero, febrero], new Date(2027, 1, 2, 12))).toBe(6600);
    // Marzo aun no esta pagado y la pausa no ha terminado: igual es un fijo.
    expect(libre(todo, [enero, febrero], new Date(2027, 2, 1, 12))).toBe(6600);
  });

  it('pagar tarde el del mes anterior no lo descuenta de este', () => {
    const atrasado = gasto('2027-01-02', 1800, { sourceRecurringId: 'Alquiler' });
    const finDeMes = rec('Alquiler', 'expense', 1800, '2027-01-28');
    expect(libre([sueldo, finDeMes], [atrasado])).toBe(6600);
  });

  it('el que se pauso a mano no cuenta', () => {
    expect(libre([sueldo, { ...alquiler, isActive: false }])).toBe(8400);
  });

  it('el anual sigue repartido en doce, aunque se pague antes', () => {
    const seguro = rec('Seguro', 'expense', 1200, '2028-01-05', {
      frequency: 'yearly', isActive: false, pausedUntil: '2028-01-05T12:00:00.000Z',
    });
    const pago = gasto('2027-01-02', 1200, { sourceRecurringId: 'Seguro' });
    expect(libre([sueldo, seguro], [pago])).toBe(8300);
  });

  it('el semanal aparta el mes entero aunque solo haya un pago anotado', () => {
    const limpieza = rec('Limpieza', 'expense', 100, '2027-01-08', { frequency: 'weekly' });
    const pago = gasto('2027-01-01', 100, { sourceRecurringId: 'Limpieza' });
    expect(libre([sueldo, limpieza], [pago])).toBe(7967);
  });

  it('el pago de un recurrente que ya se borro cuenta como gasto', () => {
    const pago = gasto('2027-01-02', 300, { sourceRecurringId: 'borrado' });
    const d = calculateDisponibleReal([sueldo], [], [pago], HOY, HOY);
    expect(d.variableEjecutado).toBe(300);
    expect(d.disponibleAjustado).toBe(8100);
  });

  it('gastado, comprometido y libre suman los ingresos', () => {
    const r = registrar(recurring, gasto('2027-01-02', 1800, { description: 'Alquiler', category: 'home' }));
    const luz = rec('Luz', 'expense', 200, '2027-01-12');
    const d = calculateDisponibleReal([...r.recurring, luz], [], [r.tx, gasto('2027-01-02', 50)], HOY, HOY);
    const gastado = d.fijosPagados + d.variableEjecutado;
    const comprometido = d.comprometido - d.fijosPagados + d.ahorroMetas;
    expect(gastado + comprometido + d.disponibleAjustado).toBe(d.totalIngresos);
  });
});

describe('pestana Fijos y tarjeta 50/30/20', () => {
  const recurring = [sueldo, alquiler, rec('Luz', 'expense', 200, '2027-01-12')];
  const goals = [meta(3500, 1450, '2027-06-30')];
  const sueldoAnotado = ingreso('2027-01-01', 4200);
  const regla = (lista: RecurringTransaction[], tx: Transaction[]) =>
    calculateRule503020(lista, [], goals, tx, HOY, HOY);

  it('un fijo pagado antes sigue en la lista del celular', () => {
    const antes = resumenFijos(recurring);
    const r = registrar(recurring, gasto('2027-01-02', 1800, { description: 'Alquiler', category: 'home' }));
    const despues = resumenFijos(r.recurring);
    expect(despues.fijos.map(f => f.r.id)).toEqual(antes.fijos.map(f => f.r.id));
    expect(despues.total).toBe(antes.total);
    expect(despues.pct).toBe(antes.pct);
  });

  it('el fijo pausado a mano sale de la lista', () => {
    const [sueldo, ...gastos] = recurring;
    const pausados = [sueldo, ...gastos.map(g => ({ ...g, isActive: false }))];
    expect(resumenFijos(pausados).fijos).toEqual([]);
  });

  it('50/30/20 no cuenta dos veces un sueldo anotado a mano', () => {
    expect(regla(recurring, [sueldoAnotado]).totalIncome).toBe(8400);
  });

  it('«Lo que mas pagas» conserva el fijo pagado antes', () => {
    const r = registrar(recurring, gasto('2027-01-02', 1800, { description: 'Alquiler', category: 'home' }));
    const nombres = (lista: RecurringTransaction[]) => getTopSubscriptions([], lista, 5).map(i => i.name);
    expect(nombres(r.recurring)).toEqual(nombres(recurring));
    expect(nombres(r.recurring)).toContain('Alquiler');
  });

  it('la proyeccion de caja sigue contando el fijo pagado antes', () => {
    const r = registrar(recurring, gasto('2027-01-02', 1800, { description: 'Alquiler', category: 'home' }));
    const final = (lista: RecurringTransaction[]) => {
      const puntos = calculateCashflowForecast([], lista);
      return puntos[puntos.length - 1].cumulative;
    };
    expect(final(r.recurring)).toBe(final(recurring));
    // Pausado a mano si deja de restar.
    const sinAlquiler = recurring.map(x => (x.id === 'Alquiler' ? { ...x, isActive: false } : x));
    expect(final(sinAlquiler)).toBeGreaterThan(final(recurring));
  });

  it('50/30/20 no cambia al pagar un fijo antes de su fecha', () => {
    const antes = regla(recurring, []);
    const r = registrar(recurring, gasto('2027-01-02', 1800, { description: 'Alquiler', category: 'home' }));
    const despues = regla(r.recurring, [r.tx]);
    expect(despues.comprometido.amount).toBe(antes.comprometido.amount);
    expect(despues.totalIncome).toBe(antes.totalIncome);
  });
});

describe('Suscripciones y vista Recurrentes', () => {
  const recurring = [sueldo, alquiler, rec('Luz', 'expense', 200, '2027-01-12')];
  const pagarAlquiler = () =>
    registrar(recurring, gasto('2027-01-02', 1800, { description: 'Alquiler', category: 'home' })).recurring;
  const total = (lista: RecurringTransaction[]) =>
    getSubscriptionStats(collectSubscriptions([], lista)).monthlyTotal;

  it('Suscripciones sigue sumando el fijo pagado antes', () => {
    expect(total(pagarAlquiler())).toBe(total(recurring));
    expect(total(recurring)).toBe(2000);
  });

  it('la vista Recurrentes no lo trata como pausado', () => {
    const pagado = pagarAlquiler();
    expect(savingsIfPaused(pagado)).toBe(0);
    // La proyeccion es de lo que falta cobrar: enero ya se pago, y desde febrero
    // el alquiler sigue ahi.
    const gastosPorMes = getMonthlyTotals(pagado, 3, HOY).map(m => m.expense);
    expect(gastosPorMes).toEqual([200, 2000, 2000]);
    expect(calculateRecurringHealthScore(pagado).score).toBe(calculateRecurringHealthScore(recurring).score);
  });

  it('pausarlo a mano despues de pagarlo antes si lo saca', () => {
    const pagado = pagarAlquiler()[1];
    const reanudado = alternarPausa(pagado);
    expect(reanudado.isActive).toBe(true);
    const pausado = alternarPausa(reanudado);
    expect(pausado.pausedUntil).toBeUndefined();
    expect(sigueVigente(pausado)).toBe(false);
    expect(savingsIfPaused([pausado])).toBe(1800);
  });
});
