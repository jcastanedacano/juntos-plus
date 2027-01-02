// Calculos del tablero de escritorio. Todos reciben importes ya convertidos a
// la moneda del hogar (projectToBase y compania): aqui no se sabe de cambios.
import { addDays, addMonths, addWeeks, addYears, differenceInCalendarDays, startOfDay, subMonths, format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Budget, RecurringTransaction, Transaction } from '../types';
import { parseDateOnly, toDateInputValue } from './stableDate';

export const claveDeMes = (mes: Date): string => format(mes, 'yyyy-MM');

const delMes = (t: Transaction, clave: string): boolean =>
  toDateInputValue(t.date).slice(0, 7) === clave;

export interface PagoProximo {
  id: string;
  descripcion: string;
  monto: number;
  fecha: Date;
  enDias: number;
}

/**
 * Gastos recurrentes que caen entre hoy y `dias` dias mas, el mas cercano
 * primero. Cada repeticion se cuenta desde la fecha guardada (y no desde la
 * repeticion anterior) para que un pago del 31 no se quede en el 28.
 */
export function proximosPagos(
  recurrentes: RecurringTransaction[],
  hoy: Date = new Date(),
  dias = 7,
): PagoProximo[] {
  const desde = startOfDay(hoy);
  const salto = { daily: addDays, weekly: addWeeks, monthly: addMonths, yearly: addYears };
  return recurrentes
    .filter(r => r.isActive && r.type === 'expense')
    .flatMap(r => {
      const ancla = parseDateOnly(toDateInputValue(r.nextDate));
      if (isNaN(ancla.getTime())) return [];
      let fecha = ancla;
      for (let i = 1; fecha < desde && i < 5000; i++) fecha = salto[r.frequency](ancla, i);
      const enDias = differenceInCalendarDays(fecha, desde);
      if (enDias < 0 || enDias > dias) return [];
      return [{ id: r.id, descripcion: r.description, monto: r.amount, fecha, enDias }];
    })
    .sort((a, b) => a.enDias - b.enDias || b.monto - a.monto);
}

export interface MesDeFlujo {
  clave: string;
  etiqueta: string;
  ingresos: number;
  gastos: number;
}

/** Los `cuantos` meses que terminan en `hasta`, del mas antiguo al mas nuevo. */
export function serieMensual(movimientos: Transaction[], hasta: Date, cuantos = 6): MesDeFlujo[] {
  return Array.from({ length: cuantos }, (_, i) => {
    const mes = subMonths(hasta, cuantos - 1 - i);
    const clave = claveDeMes(mes);
    const suma = (tipo: Transaction['type']) =>
      movimientos.filter(t => t.type === tipo && delMes(t, clave)).reduce((s, t) => s + t.amount, 0);
    return {
      clave,
      etiqueta: format(mes, 'MMM', { locale: es }).replace('.', ''),
      ingresos: suma('income'),
      gastos: suma('expense'),
    };
  });
}

export interface PorcionDeGasto {
  id: string;
  monto: number;
  pct: number;
}

export const RESTO = '__resto__';

/** Gasto del mes por categoria; lo que pasa de `maximo` se junta en una porcion. */
export function gastoPorCategoria(
  movimientos: Transaction[],
  mes: Date,
  maximo = 5,
): { total: number; porciones: PorcionDeGasto[] } {
  const clave = claveDeMes(mes);
  const montos = new Map<string, number>();
  for (const t of movimientos) {
    if (t.type !== 'expense' || !delMes(t, clave)) continue;
    montos.set(t.category, (montos.get(t.category) || 0) + t.amount);
  }
  const total = [...montos.values()].reduce((s, m) => s + m, 0);
  const orden = [...montos.entries()].sort((a, b) => b[1] - a[1]);
  // Juntar una sola categoria en «resto» no ahorra ninguna fila.
  const corte = orden.length > maximo + 1 ? maximo : orden.length;
  const filas = orden.slice(0, corte);
  const resto = orden.slice(corte).reduce((s, [, m]) => s + m, 0);
  if (resto > 0) filas.push([RESTO, resto]);
  return {
    total,
    porciones: filas.map(([id, monto]) => ({ id, monto, pct: total > 0 ? (monto / total) * 100 : 0 })),
  };
}

export interface LimiteDelMes {
  limite: number;
  /** Gastado en las categorias que tienen presupuesto. */
  gastado: number;
  /** Gastado en categorias sin presupuesto: no cuenta contra el limite. */
  fuera: number;
  queda: number;
  pct: number;
}

/**
 * El limite es la suma de los presupuestos, y contra el solo se cuenta lo
 * gastado en esas categorias. Sumar todo el gasto contra unos pocos
 * presupuestos daria porcentajes de 900% que no dicen nada.
 */
export function limiteDelMes(presupuestos: Budget[], movimientos: Transaction[], mes: Date): LimiteDelMes {
  const clave = claveDeMes(mes);
  const alMes = (b: Budget) =>
    b.period === 'weekly' ? b.amount * 4.33 : b.period === 'yearly' ? b.amount / 12 : b.amount;
  const limite = presupuestos.reduce((s, b) => s + alMes(b), 0);
  const conPresupuesto = new Set(presupuestos.map(b => b.categoryId));
  let gastado = 0;
  let fuera = 0;
  for (const t of movimientos) {
    if (t.type !== 'expense' || !delMes(t, clave)) continue;
    if (conPresupuesto.has(t.category)) gastado += t.amount;
    else fuera += t.amount;
  }
  return { limite, gastado, fuera, queda: limite - gastado, pct: limite > 0 ? (gastado / limite) * 100 : 0 };
}

/**
 * Los movimientos mas recientes. Dentro de un mismo dia va primero el ultimo
 * anotado (la lista se guarda en orden de llegada), para que lo que se acaba de
 * registrar se vea arriba.
 */
export function ultimosMovimientos(movimientos: Transaction[], cuantos: number): Transaction[] {
  return [...movimientos]
    .reverse()
    .sort((a, b) => parseDateOnly(b.date).getTime() - parseDateOnly(a.date).getTime())
    .slice(0, cuantos);
}
