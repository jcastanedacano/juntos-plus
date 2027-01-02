// Fila de abajo del escritorio: movimientos recientes, tarjeta y limite del mes.
import { useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Account, Transaction } from '../../types';
import { formatCurrency } from '../../utils/calculations';
import { getCategoryById } from '../../utils/categoryHelpers';
import { LimiteDelMes, ultimosMovimientos } from '../../utils/escritorio';
import { useOwnerLabels } from '../../utils/ownerLabels';
import { parseDateOnly } from '../../utils/stableDate';

// ─── Movimientos recientes ───────────────────────────────────────────────

type Filtro = 'todos' | 'expense' | 'income';
const FILTROS: { id: Filtro; etiqueta: string }[] = [
  { id: 'todos', etiqueta: 'Todos' },
  { id: 'expense', etiqueta: 'Gastos' },
  { id: 'income', etiqueta: 'Ingresos' },
];

interface ActividadProps {
  movimientos: Transaction[];
  cuentas: Account[];
  moneda: string;
  onEditar: (movimiento: Transaction) => void;
  onVerTodos: () => void;
}

export function ActividadCard({ movimientos, cuentas, moneda, onEditar, onVerTodos }: ActividadProps) {
  const etiquetas = useOwnerLabels();
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const nombres = new Map(cuentas.map(c => [c.id, c.name]));
  const filas = ultimosMovimientos(
    movimientos.filter(t => filtro === 'todos' || t.type === filtro),
    8,
  );

  const quien = (t: Transaction) =>
    t.paidBy === 'both' ? 'Ambos' : t.paidBy ? etiquetas[t.paidBy] : '—';

  return (
    <section className="esc-card esc-actividad" aria-label="Movimientos recientes">
      <div className="esc-head">
        <h2>Movimientos recientes</h2>
        <div className="esc-head-derecha">
          <div className="esc-segmentos" role="group" aria-label="Filtrar movimientos">
            {FILTROS.map(f => (
              <button type="button" key={f.id} aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>
                {f.etiqueta}
              </button>
            ))}
          </div>
          <button type="button" className="esc-link" onClick={onVerTodos}>Ver todos</button>
        </div>
      </div>
      {filas.length === 0 ? (
        <p className="esc-vacio">No hay movimientos.</p>
      ) : (
        <table className="esc-tabla">
          <thead>
            <tr>
              <th scope="col">Movimiento</th>
              <th scope="col" className="esc-col-cuenta">Cuenta</th>
              <th scope="col" className="esc-col-quien">Pagó</th>
              <th scope="col">Fecha</th>
              <th scope="col" className="esc-num">Monto</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(t => {
              const categoria = getCategoryById(t.category);
              return (
                <tr key={t.id}>
                  <td>
                    <button type="button" className="esc-fila-boton" onClick={() => onEditar(t)} title="Editar">
                      <span className="esc-icono" aria-hidden="true">{categoria?.icon || '📦'}</span>
                      <span>
                        <strong>{t.description || categoria?.name || t.category}</strong>
                        <span className="esc-suave">{categoria?.name || t.category}</span>
                      </span>
                    </button>
                  </td>
                  <td className="esc-col-cuenta">{nombres.get(t.accountId) || '—'}</td>
                  <td className="esc-col-quien">{quien(t)}</td>
                  <td>{format(parseDateOnly(t.date), 'd MMM', { locale: es })}</td>
                  <td className={`esc-num ${t.type === 'income' ? 'esc-bien' : ''}`}>
                    {t.type === 'income' ? '+' : '−'}{formatCurrency(t.amount, t.currency || moneda)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

// ─── Tarjeta de credito ──────────────────────────────────────────────────

const diasHasta = (dia: number, hoy = new Date()): number => {
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const destino = new Date(hoy.getFullYear(), hoy.getMonth(), dia);
  if (destino < inicio) destino.setMonth(destino.getMonth() + 1);
  return Math.round((destino.getTime() - inicio.getTime()) / 86_400_000);
};

interface TarjetaProps {
  tarjetas: Account[];
  moneda: string;
  onVerCredito: () => void;
}

export function TarjetaCard({ tarjetas, moneda, onVerCredito }: TarjetaProps) {
  const [elegida, setElegida] = useState<string | null>(null);
  const tarjeta = tarjetas.find(t => t.id === elegida) ?? tarjetas[0];
  if (!tarjeta) return null;
  const uso = tarjeta.creditLimit ? Math.min((tarjeta.balance / tarjeta.creditLimit) * 100, 100) : null;
  const paga = tarjeta.paymentDueDay ? diasHasta(tarjeta.paymentDueDay) : null;

  return (
    <section className="esc-card esc-tarjeta" aria-label="Tarjeta de crédito">
      <div className="esc-head">
        <h2>Tarjeta</h2>
        <button type="button" className="esc-link" onClick={onVerCredito}>Ver crédito</button>
      </div>
      {tarjetas.length > 1 && (
        <div className="esc-segmentos esc-segmentos--envuelve" role="group" aria-label="Elegir tarjeta">
          {tarjetas.map(t => (
            <button type="button" key={t.id} aria-pressed={t.id === tarjeta.id} onClick={() => setElegida(t.id)}>
              {t.lastFourDigits ? `•• ${t.lastFourDigits}` : t.name}
            </button>
          ))}
        </div>
      )}
      <div className="esc-plastico">
        <div className="esc-plastico-nombre">{tarjeta.name}</div>
        <div className="esc-plastico-numero">•••• •••• •••• {tarjeta.lastFourDigits || '••••'}</div>
        <div className="esc-plastico-banco">{tarjeta.bank || 'Crédito'}</div>
      </div>
      <div className="esc-tarjeta-datos">
        <div>
          <span className="esc-suave">Deuda</span>
          <strong>{formatCurrency(tarjeta.balance, moneda)}</strong>
        </div>
        {paga !== null && (
          <div className="esc-derecha">
            <span className="esc-suave">Pago</span>
            <strong className={paga <= 3 ? 'esc-mal' : ''}>
              {paga === 0 ? 'Hoy' : paga === 1 ? 'Mañana' : `En ${paga} días`}
            </strong>
          </div>
        )}
      </div>
      {uso !== null && (
        <>
          <div className="esc-progreso"><span style={{ width: `${uso}%` }} /></div>
          <span className="esc-suave">
            {uso.toFixed(0)}% de la línea de {formatCurrency(tarjeta.creditLimit!, moneda)}
          </span>
        </>
      )}
    </section>
  );
}

// ─── Limite del mes ──────────────────────────────────────────────────────

const TRAMOS = 24;

interface LimiteProps {
  limite: LimiteDelMes;
  moneda: string;
  diasRestantes: number;
  onPresupuestos: () => void;
}

export function LimiteCard({ limite, moneda, diasRestantes, onPresupuestos }: LimiteProps) {
  const pasado = limite.queda < 0;
  const llenos = Math.min(Math.round((limite.pct / 100) * TRAMOS), TRAMOS);

  return (
    <section className="esc-card esc-limite" aria-label="Límite del mes">
      <div className="esc-head">
        <h2>Límite del mes</h2>
        {limite.limite > 0 && (
          <span className={`esc-chip ${pasado ? 'esc-chip--alerta' : 'esc-chip--bien'}`}>
            {pasado ? 'Pasado' : 'En orden'}
          </span>
        )}
      </div>
      {limite.limite === 0 ? (
        <>
          <p className="esc-vacio">Pongan un presupuesto para ver cuánto les queda.</p>
          <button type="button" className="esc-boton" onClick={onPresupuestos}>Ir a presupuestos</button>
        </>
      ) : (
        <>
          <div className="esc-limite-monto">
            <strong className={pasado ? 'esc-mal' : ''}>{formatCurrency(Math.abs(limite.queda), moneda)}</strong>
            <span className="esc-suave">{pasado ? 'por encima' : 'disponibles'}</span>
          </div>
          <div className={`esc-tramos ${pasado ? 'esc-tramos--mal' : ''}`} aria-hidden="true">
            {Array.from({ length: TRAMOS }, (_, i) => <i key={i} className={i < llenos ? 'lleno' : ''} />)}
          </div>
          <div className="esc-limite-pie">
            <span>
              {formatCurrency(limite.gastado, moneda)} de {formatCurrency(limite.limite, moneda)} · {limite.pct.toFixed(0)}%
            </span>
            <span className="esc-suave">{diasRestantes} {diasRestantes === 1 ? 'día' : 'días'} más</span>
          </div>
          <div className="esc-limite-pie">
            <span className="esc-suave">
              {limite.fuera > 0
                ? `Aparte, ${formatCurrency(limite.fuera, moneda)} en categorías sin presupuesto`
                : 'Todo el gasto tiene presupuesto'}
            </span>
            <button type="button" className="esc-link" onClick={onPresupuestos}>Ajustar</button>
          </div>
        </>
      )}
    </section>
  );
}
