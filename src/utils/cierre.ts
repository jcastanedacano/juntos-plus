/**
 * Cierre de mes, al modo del Kakebo: cuanto entro, cuanto se queria guardar y
 * cuanto quedo, en que se fue y que se va a mejorar.
 *
 * Los montos se calculan de los movimientos cada vez que se miran, asi que un
 * gasto apuntado tarde corrige el cierre. Solo se guarda lo que alguien
 * escribe: la nota de cada persona y la meta de ahorro de un mes.
 */
import { format, addMonths, subMonths } from 'date-fns';
import { es } from 'date-fns/locale';
import { Cierre, Transaction } from '../types';
import { parseDateOnly } from './stableDate';

export const LIMITE_MEJORA = 280;

export type Autor = 'me' | 'partner';

/** 'yyyy-MM' del dia dado. */
export const claveMes = (fecha: Date): string => format(fecha, 'yyyy-MM');

const aFecha = (mes: string): Date => parseDateOnly(`${mes}-01`);

export const mesAnterior = (mes: string): string => claveMes(subMonths(aFecha(mes), 1));
export const mesSiguiente = (mes: string): string => claveMes(addMonths(aFecha(mes), 1));
export const nombreDelMes = (mes: string): string => format(aFecha(mes), 'MMMM', { locale: es });

export const idNota = (mes: string, autor: Autor): string => `${mes}:${autor}`;
export const idMeta = (mes: string): string => `meta:${mes}`;

export const notaDe = (cierres: Cierre[], mes: string, autor: Autor): string =>
  cierres.find(c => c.id === idNota(mes, autor))?.mejorar?.trim() || '';

/** La meta de ahorro fijada PARA ese mes; undefined si nadie puso una. */
export const metaDe = (cierres: Cierre[], mes: string): Cierre | undefined => {
  const c = cierres.find(x => x.id === idMeta(mes));
  return c && typeof c.meta === 'number' && c.meta > 0 ? c : undefined;
};

/** Lo guardado tras aplicar cambios: cada uno reemplaza al de su mismo id. */
export function aplicarCierres(actuales: Cierre[], cambios: Cierre[]): Cierre[] {
  const porId = new Map(actuales.map(c => [c.id, c]));
  for (const c of cambios) porId.set(c.id, c);
  return [...porId.values()];
}

export interface ResumenDelMes {
  ingresos: number;
  gastos: number;
  quedo: number;
  /** Las tres categorias en las que mas se gasto. */
  mayores: { categoria: string; monto: number }[];
  /** null si el mes anterior no tiene gastos con que comparar. */
  gastosMesAnterior: number | null;
}

const delMes = (transacciones: Transaction[], mes: string): Transaction[] =>
  transacciones.filter(t => claveMes(parseDateOnly(t.date)) === mes);

const suma = (lista: Transaction[], tipo: Transaction['type']): number =>
  Math.round(lista.filter(t => t.type === tipo).reduce((s, t) => s + t.amount, 0) * 100) / 100;

/** `transacciones` ya en la moneda del hogar. */
export function resumenDelMes(transacciones: Transaction[], mes: string): ResumenDelMes {
  const lista = delMes(transacciones, mes);
  const ingresos = suma(lista, 'income');
  const gastos = suma(lista, 'expense');

  const porCategoria = new Map<string, number>();
  for (const t of lista) {
    if (t.type !== 'expense') continue;
    porCategoria.set(t.category, (porCategoria.get(t.category) || 0) + t.amount);
  }
  const mayores = [...porCategoria]
    .map(([categoria, monto]) => ({ categoria, monto }))
    .sort((a, b) => b.monto - a.monto)
    .slice(0, 3);

  const previo = suma(delMes(transacciones, mesAnterior(mes)), 'expense');

  return {
    ingresos,
    gastos,
    quedo: Math.round((ingresos - gastos) * 100) / 100,
    mayores,
    gastosMesAnterior: previo > 0 ? previo : null,
  };
}

export type TarjetaCierre =
  /** El mes pasado esta esperando lo que quiero mejorar. */
  | { tipo: 'cerrar'; mes: string; parejaYaEscribio: boolean }
  /** Ya lo escribi: durante el mes en curso se ve lo que nos propusimos. */
  | { tipo: 'propositos'; mes: string; mesEnCurso: string }
  /** Mirando un mes pasado. */
  | { tipo: 'ver'; mes: string; escrito: boolean }
  | null;

export function tarjetaDelCierre(
  cierres: Cierre[],
  transacciones: Transaction[],
  hoy: Date,
  mesVisto: Date,
  yo: Autor,
): TarjetaCierre {
  const enCurso = claveMes(hoy);
  const visto = claveMes(mesVisto);

  const hayAlgo = (mes: string) =>
    delMes(transacciones, mes).length > 0 || cierres.some(c => c.autor && c.mes === mes);

  if (visto < enCurso) {
    return hayAlgo(visto) ? { tipo: 'ver', mes: visto, escrito: Boolean(notaDe(cierres, visto, yo)) } : null;
  }

  const ultimo = mesAnterior(enCurso);
  if (!hayAlgo(ultimo)) return null;
  if (notaDe(cierres, ultimo, yo)) return { tipo: 'propositos', mes: ultimo, mesEnCurso: enCurso };
  const pareja: Autor = yo === 'me' ? 'partner' : 'me';
  return { tipo: 'cerrar', mes: ultimo, parejaYaEscribio: Boolean(notaDe(cierres, ultimo, pareja)) };
}
