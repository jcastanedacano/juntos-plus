import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SubscriptionCard } from '../../components/subscriptions/SubscriptionCard';
import { SubscriptionCalendar } from '../../components/subscriptions/SubscriptionCalendar';
import { SubscriptionTimeline } from '../../components/subscriptions/SubscriptionTimeline';
import { detectSubscriptions, recurringToSubscription } from '../subscriptionDetector';
import { Transaction } from '../../types';

// El fallo solo se ve al oeste de Greenwich: 'yyyy-MM-dd' leido con new Date()
// es medianoche UTC y en Lima cae el dia anterior.
const HUSO = process.env.TZ;
beforeAll(() => {
  process.env.TZ = 'America/Lima';
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 0, 2, 12));
});
afterAll(() => {
  vi.useRealTimers();
  if (HUSO === undefined) delete process.env.TZ;
  else process.env.TZ = HUSO;
});

const suscripcion = (nextDate: string) => recurringToSubscription({
  id: 'luz', type: 'expense', amount: 132.4, category: 'bills', description: 'Luz',
  frequency: 'monthly', nextDate: `${nextDate}T12:00:00.000Z`, isActive: true,
});

/** El texto que se ve, sin etiquetas. */
const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const nada = () => {};
const tarjeta = (nextDate: string) => texto(renderToStaticMarkup(createElement(SubscriptionCard, {
  subscription: suscripcion(nextDate), currency: 'PEN', onConfirm: nada, onDismiss: nada,
})));

describe('el proximo cobro sale el dia que es', () => {
  it('en la tarjeta', () => {
    expect(tarjeta('2027-01-06')).toMatch(/\b6 ene/i);
    expect(tarjeta('2027-01-06')).toContain('En 4d');
  });

  it('en la linea de tiempo', () => {
    const t = texto(renderToStaticMarkup(createElement(SubscriptionTimeline, {
      subscriptions: [suscripcion('2027-01-06')], currency: 'PEN',
    })));
    expect(t).toMatch(/\b6 ene/i);
  });

  it('en la lista del calendario', () => {
    const html = renderToStaticMarkup(createElement(SubscriptionCalendar, {
      subscriptions: [suscripcion('2027-01-06')], currency: 'PEN',
    }));
    const lista = texto(html.slice(html.indexOf('sub-cal-list-title')));
    expect(lista).toMatch(/\b6 ene/i);
  });

  it('un cobro de hoy dice Hoy y no Vencido', () => {
    expect(tarjeta('2027-01-02')).toContain('Hoy');
    expect(tarjeta('2027-01-02')).not.toContain('Vencido');
    expect(tarjeta('2027-01-01')).toContain('Vencido');
  });

  it('en el aviso de cobro no detectado', () => {
    const pago = (date: string): Transaction => ({
      id: date, type: 'expense', amount: 45, category: 'subscriptions',
      description: 'Gimnasio', date, accountId: 'a1',
    });
    const [sub] = detectSubscriptions([pago('2026-09-03'), pago('2026-10-03'), pago('2026-11-03')]);
    const aviso = sub.alerts.find(a => a.type === 'missing_charge');
    expect(aviso?.message).toContain('3/12/2026');
  });
});
