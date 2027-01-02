// En que situacion esta cada suscripcion, para filtrarlas y marcarlas. Una
// puede estar en varias: vencida y ademas con el precio cambiado.
import { differenceInCalendarDays } from 'date-fns';
import { DetectedSubscription, SubscriptionAlert } from '../types';
import { parseDateOnly } from './stableDate';

export type EstadoSuscripcion = 'proxima' | 'vencida' | 'precio' | 'revisar';

export const ESTADOS: { id: EstadoSuscripcion; filtro: string; marca: string; color: string }[] = [
  { id: 'proxima', filtro: 'Próximos 7 días', marca: 'Pago próximo', color: 'var(--accent-blue)' },
  { id: 'vencida', filtro: 'Vencidos', marca: 'Pago vencido', color: 'var(--danger)' },
  { id: 'precio', filtro: 'Cambió el precio', marca: 'Subió de precio', color: 'var(--warning)' },
  { id: 'revisar', filtro: 'Por revisar', marca: 'Conviene revisar', color: 'var(--text-secondary)' },
];

/** `duplicadas`: ids que comparten servicio con otra (dos de musica, p. ej.). */
export function estadosDe(
  s: DetectedSubscription,
  hoy: Date = new Date(),
  duplicadas: ReadonlySet<string> = new Set()
): EstadoSuscripcion[] {
  const dias = differenceInCalendarDays(parseDateOnly(s.nextExpectedDate), hoy);
  const avisa = (tipo: SubscriptionAlert['type']) => s.alerts.some(a => a.type === tipo);
  const vencida = dias < 0 || avisa('missing_charge');

  const estados: EstadoSuscripcion[] = [];
  if (!vencida && dias <= 7) estados.push('proxima');
  if (vencida) estados.push('vencida');
  if (avisa('price_increase')) estados.push('precio');
  // Lo que la app solo supone, lo cobrado dos veces y lo repetido.
  if (avisa('double_charge') || duplicadas.has(s.id) || (!s.isConfirmed && s.confidence !== 'high')) {
    estados.push('revisar');
  }
  return estados;
}
