import { Transaction, RecurringTransaction, Budget, FinancialInsight } from '../types';
import { startOfMonth, endOfMonth, isWithinInterval, subMonths, differenceInDays, format, getDaysInMonth } from 'date-fns';
import { toMonthlyAmount } from './recurringCalculations';
import { getCategoryById } from './categoryHelpers';
import { parseDateOnly } from './stableDate';
import { DisponibleRealBreakdown, esMesCerrado } from './calculations';

function getMonthTransactions(transactions: Transaction[], month: Date): Transaction[] {
  const start = startOfMonth(month);
  const end = endOfMonth(month);
  return transactions.filter(t => isWithinInterval(parseDateOnly(t.date), { start, end }));
}

function getCategoryAverage(transactions: Transaction[], category: string, currentMonth: Date, months: number = 3): number {
  let total = 0;
  for (let i = 1; i <= months; i++) {
    const m = subMonths(currentMonth, i);
    const monthTx = getMonthTransactions(transactions, m);
    total += monthTx
      .filter(t => t.type === 'expense' && t.category === category)
      .reduce((s, t) => s + t.amount, 0);
  }
  return total / months;
}

/** El nombre que la persona ve en el resto de la app; `category` es el id. */
const nombreDe = (categoria: string) => getCategoryById(categoria)?.name || categoria;

export function generateInsights(
  transactions: Transaction[],
  recurring: RecurringTransaction[],
  budgets: Budget[],
  currentMonth?: Date,
  disponible?: DisponibleRealBreakdown
): FinancialInsight[] {
  const ref = currentMonth || new Date();
  const insights: FinancialInsight[] = [];
  const currentTx = getMonthTransactions(transactions, ref);
  const today = new Date();
  // En un mes cerrado solo vale lo que describe lo ocurrido: nada de
  // proyecciones, presupuesto diario ni las suscripciones de hoy.
  const cerrado = esMesCerrado(ref, today);
  let id = 0;

  // Con el disponible en rojo, o sin un solo ingreso contra el que medir, no
  // cabe felicitar a nadie.
  const sinIngresos = disponible !== undefined && disponible.totalIngresos === 0;
  const enRojo = disponible !== undefined && disponible.disponibleAjustado < 0;

  // 0. Faltan los ingresos: no es que se haya gastado de mas.
  if (!cerrado && sinIngresos && enRojo) {
    const porCubrir = -disponible!.disponibleAjustado;
    insights.push({
      id: `insight_${++id}`,
      type: 'missing_income',
      title: `Faltan los ingresos de ${ref.toLocaleDateString('es-PE', { month: 'long' }).toLowerCase()}`,
      description: `Hay S/ ${porCubrir.toFixed(0)} entre fijos, metas y gastos, y ningún ingreso anotado ni recurrente. Regístralo para saber cuánto queda.`,
      severity: 'warning',
      value: porCubrir,
    });
  }

  // 1. Phantom spending: small recurring charges that add up
  const smallRecurring = recurring.filter(r =>
    r.isActive && r.type === 'expense' && toMonthlyAmount(r) < 20
  );
  const totalPhantom = smallRecurring.reduce((s, r) => s + toMonthlyAmount(r), 0);
  if (!cerrado && totalPhantom > 100 && smallRecurring.length >= 3) {
    insights.push({
      id: `insight_${++id}`,
      type: 'phantom_spending',
      title: 'Gasto fantasma detectado',
      description: `${smallRecurring.length} pagos pequeños suman S/ ${totalPhantom.toFixed(0)}/mes (S/ ${(totalPhantom * 12).toFixed(0)}/año). Revisa si todos son necesarios.`,
      severity: 'warning',
      value: totalPhantom,
      action: 'Ver suscripciones',
    });
  }

  // 2. Unusual spending by category
  const currentExpenses = currentTx.filter(t => t.type === 'expense');
  const categorySpending = new Map<string, number>();
  for (const tx of currentExpenses) {
    categorySpending.set(tx.category, (categorySpending.get(tx.category) || 0) + tx.amount);
  }

  for (const [category, amount] of categorySpending) {
    const avg = getCategoryAverage(transactions, category, ref);
    if (avg > 0 && amount > avg * 1.3) {
      const percent = Math.round(((amount - avg) / avg) * 100);
      insights.push({
        id: `insight_${++id}`,
        type: 'unusual_spending',
        title: `Gasto inusual en ${nombreDe(category)}`,
        description: `${cerrado ? 'Gastaste' : 'Llevas'} S/ ${amount.toFixed(0)} ${cerrado ? 'ese' : 'este'} mes, un ${percent}% más que tu promedio de S/ ${avg.toFixed(0)}.`,
        severity: percent > 50 ? 'danger' : 'warning',
        value: amount - avg,
        category,
      });
    }
  }

  // 3. Month forecast
  const totalExpenses = currentExpenses.reduce((s, t) => s + t.amount, 0);
  const totalIncome = currentTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const dayOfMonth = today.getDate();
  const daysInMonth = getDaysInMonth(ref);
  const daysRemaining = Math.max(0, daysInMonth - dayOfMonth);

  // Add pending recurring expenses
  const pendingRecurring = recurring
    .filter(r => r.isActive && r.type === 'expense')
    .reduce((s, r) => {
      const nextDate = new Date(r.nextDate);
      if (nextDate > today && nextDate <= endOfMonth(ref)) {
        return s + r.amount;
      }
      return s;
    }, 0);

  const expectedIncome = recurring
    .filter(r => r.isActive && r.type === 'income')
    .reduce((s, r) => s + toMonthlyAmount(r), 0);

  const projectedExpenses = totalExpenses + pendingRecurring + (totalExpenses / Math.max(dayOfMonth, 1)) * daysRemaining * 0.5;
  const projectedBalance = (totalIncome || expectedIncome) - projectedExpenses;

  if (!cerrado && dayOfMonth >= 5 && !sinIngresos && !(enRojo && projectedBalance >= 0)) {
    insights.push({
      id: `insight_${++id}`,
      type: 'month_forecast',
      title: 'Proyección de cierre de mes',
      description: projectedBalance >= 0
        ? `Estimamos que cerrarás el mes con +S/ ${projectedBalance.toFixed(0)} de balance.`
        : `A este ritmo, podrías cerrar el mes con -S/ ${Math.abs(projectedBalance).toFixed(0)}.`,
      severity: projectedBalance >= 0 ? 'success' : 'danger',
      value: projectedBalance,
    });
  }

  // 4. Spending pace
  if (!cerrado && dayOfMonth >= 3) {
    const dailyRate = totalExpenses / dayOfMonth;
    const projectedTotal = dailyRate * daysInMonth;
    const monthlyBudget = budgets.reduce((s, b) => {
      if (b.period === 'monthly') return s + b.amount;
      if (b.period === 'weekly') return s + b.amount * 4.33;
      if (b.period === 'yearly') return s + b.amount / 12;
      return s;
    }, 0);

    const overBudget = projectedTotal > monthlyBudget;
    // «Vas bien» necesita algo gastado, ingresos y el disponible en positivo.
    const puedeFelicitar = totalExpenses > 0 && !sinIngresos && !enRojo;
    if (monthlyBudget > 0 && (overBudget || puedeFelicitar)) {
      insights.push({
        id: `insight_${++id}`,
        type: 'spending_pace',
        title: overBudget ? 'Ritmo de gasto elevado' : 'Buen ritmo de gasto',
        description: overBudget
          ? `A S/ ${dailyRate.toFixed(0)}/día, proyectas gastar S/ ${projectedTotal.toFixed(0)} (presupuesto: S/ ${monthlyBudget.toFixed(0)}).`
          : `Vas bien: S/ ${dailyRate.toFixed(0)}/día, proyección S/ ${projectedTotal.toFixed(0)} de S/ ${monthlyBudget.toFixed(0)} presupuestados.`,
        severity: overBudget ? 'warning' : 'success',
        value: dailyRate,
      });
    }
  }

  // 5. Daily budget remaining. No se calcula aqui: es la misma cifra que la
  // de Inicio, y quien llama la pasa ya hecha.
  if (!cerrado && disponible && !sinIngresos && (disponible.diasRestantes > 0 || enRojo)) {
    const { disponibleAjustado: libre, disponiblePorDia: porDia, diasRestantes } = disponible;

    const diaGastable: FinancialInsight = {
      id: `insight_${++id}`,
      type: 'daily_budget',
      title: enRojo ? 'Gastos por encima de lo disponible' : 'Presupuesto diario disponible',
      description: libre > 0
        ? `Te quedan S/ ${libre.toFixed(0)} para ${diasRestantes} días → S/ ${porDia.toFixed(0)} por día.`
        : `Van S/ ${Math.abs(libre).toFixed(0)} por encima de lo que quedaba libre este mes.`,
      severity: porDia > 50 ? 'info' : porDia > 0 ? 'warning' : 'danger',
      value: porDia,
    };
    // En rojo va primero: Inicio solo enseña tres.
    if (enRojo) insights.unshift({ ...diaGastable, severity: 'danger' });
    else insights.push(diaGastable);
  }

  // 6. Trend alerts (categories growing month over month)
  const prevMonth = subMonths(ref, 1);
  const prev2Month = subMonths(ref, 2);
  const prevTx = getMonthTransactions(transactions, prevMonth);
  const prev2Tx = getMonthTransactions(transactions, prev2Month);

  const prevCategorySpending = new Map<string, number>();
  const prev2CategorySpending = new Map<string, number>();
  for (const tx of prevTx.filter(t => t.type === 'expense')) {
    prevCategorySpending.set(tx.category, (prevCategorySpending.get(tx.category) || 0) + tx.amount);
  }
  for (const tx of prev2Tx.filter(t => t.type === 'expense')) {
    prev2CategorySpending.set(tx.category, (prev2CategorySpending.get(tx.category) || 0) + tx.amount);
  }

  for (const [category, currentAmount] of categorySpending) {
    const prevAmount = prevCategorySpending.get(category) || 0;
    const prev2Amount = prev2CategorySpending.get(category) || 0;

    // Growing 3 months in a row
    if (currentAmount > prevAmount && prevAmount > prev2Amount && prev2Amount > 0) {
      const growthRate = Math.round(((currentAmount - prev2Amount) / prev2Amount) * 100);
      if (growthRate > 20) {
        insights.push({
          id: `insight_${++id}`,
          type: 'trend_alert',
          title: `Tendencia creciente: ${nombreDe(category)}`,
          description: cerrado
            ? `Esta categoría creció ${growthRate}% en los 3 meses hasta ese mes.`
            : `Esta categoría ha crecido ${growthRate}% en los últimos 3 meses.`,
          severity: 'warning',
          value: growthRate,
          category,
        });
      }
    }
  }

  return insights;
}
