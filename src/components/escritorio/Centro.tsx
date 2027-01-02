// Fila central del escritorio: gasto por categoria, metas y registro rapido.
import { FormEvent, useState } from 'react';
import { format } from 'date-fns';
import { Plus } from 'lucide-react';
import { Account, PaidBy, SavingsGoal, Transaction } from '../../types';
import { formatCurrency } from '../../utils/calculations';
import { getCategoriesByType, getCategoryById } from '../../utils/categoryHelpers';
import { PorcionDeGasto, RESTO } from '../../utils/escritorio';
import { simboloDe } from '../../utils/fxTasas';
import { useOwnerLabels } from '../../utils/ownerLabels';
import { toStableDateISO } from '../../utils/stableDate';
import { getMyOwnerRole } from '../../utils/userIdentity';

// ─── Gasto por categoria ─────────────────────────────────────────────────

const RADIO = 42;
const VUELTA = 2 * Math.PI * RADIO;

interface CategoriasProps {
  total: number;
  porciones: PorcionDeGasto[];
  moneda: string;
  onVerMovimientos: () => void;
}

export function CategoriasCard({ total, porciones, moneda, onVerMovimientos }: CategoriasProps) {
  const nombre = (id: string) => (id === RESTO ? 'Resto' : getCategoryById(id)?.name || id);
  let recorrido = 0;

  return (
    <section className="esc-card esc-categorias" aria-label="Gasto por categoría">
      <div className="esc-head">
        <h2>Gasto por categoría</h2>
        <button type="button" className="esc-link" onClick={onVerMovimientos}>Ver movimientos</button>
      </div>
      {total === 0 ? (
        <p className="esc-vacio">Todavía no hay gastos este mes.</p>
      ) : (
        <>
          <div className="esc-donut">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              {porciones.map((p, i) => {
                const largo = (p.pct / 100) * VUELTA;
                const desde = recorrido;
                recorrido += largo;
                return (
                  <circle
                    key={p.id}
                    cx="50"
                    cy="50"
                    r={RADIO}
                    style={{ stroke: `var(--esc-serie-${(i % 6) + 1})` }}
                    strokeDasharray={`${Math.max(largo - 1, 0.5)} ${VUELTA}`}
                    strokeDashoffset={-desde}
                  />
                );
              })}
            </svg>
            <div className="esc-donut-centro">
              <strong>{formatCurrency(total, moneda)}</strong>
              <span>este mes</span>
            </div>
          </div>
          <ul className="esc-lista">
            {porciones.map((p, i) => (
              <li key={p.id}>
                <i style={{ background: `var(--esc-serie-${(i % 6) + 1})` }} />
                <span className="esc-lista-nombre">{nombre(p.id)}</span>
                <strong>{formatCurrency(p.monto, moneda)}</strong>
                <span className="esc-suave">{p.pct.toFixed(0)}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

// ─── Metas ───────────────────────────────────────────────────────────────

interface MetasProps {
  metas: SavingsGoal[];
  moneda: string;
  onNueva: () => void;
  onVerTodas: () => void;
}

export function MetasCard({ metas, moneda, onNueva, onVerTodas }: MetasProps) {
  const activas = metas.filter(m => m.isActive);

  return (
    <section className="esc-card esc-metas" aria-label="Metas">
      <div className="esc-head">
        <h2>Metas <span className="esc-cuenta-total">{activas.length}</span></h2>
        <button type="button" className="esc-link" onClick={onNueva}>
          <Plus size={13} aria-hidden="true" /> Nueva
        </button>
      </div>
      {activas.length === 0 ? (
        <p className="esc-vacio">Aún no tienen metas activas.</p>
      ) : (
        <ul className="esc-metas-lista">
          {activas.slice(0, 3).map(m => {
            const pct = m.targetAmount > 0 ? Math.min((m.currentAmount / m.targetAmount) * 100, 100) : 0;
            const falta = Math.max(m.targetAmount - m.currentAmount, 0);
            return (
              <li key={m.id}>
                <div className="esc-meta-fila">
                  <span className="esc-meta-nombre"><span aria-hidden="true">{m.icon}</span> {m.name}</span>
                  <strong>{formatCurrency(m.currentAmount, moneda)}</strong>
                </div>
                <div className="esc-progreso"><span style={{ width: `${pct}%` }} /></div>
                <div className="esc-meta-fila esc-suave">
                  <span>{falta > 0 ? `Faltan ${formatCurrency(falta, moneda)}` : 'Cumplida'}</span>
                  <span>de {formatCurrency(m.targetAmount, moneda)} · {pct.toFixed(0)}%</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="esc-boton" onClick={onVerTodas}>Ver metas y aportar</button>
    </section>
  );
}

// ─── Registro rapido ─────────────────────────────────────────────────────

const ATAJOS = [20, 50, 100, 200];

interface RegistroProps {
  cuentas: Account[];
  moneda: string;
  onRegistrar: (movimiento: Omit<Transaction, 'id'>) => void;
  onMasOpciones: () => void;
}

export function RegistroRapido({ cuentas, moneda, onRegistrar, onMasOpciones }: RegistroProps) {
  const etiquetas = useOwnerLabels();
  const categorias = getCategoriesByType('expense');
  const cuentaInicial = cuentas.find(c => c.type !== 'credit')?.id ?? cuentas[0]?.id ?? 'default';
  const yo: PaidBy = getMyOwnerRole() === 'partner' ? 'partner' : 'me';

  const [monto, setMonto] = useState('');
  const [categoria, setCategoria] = useState(categorias[0]?.id ?? 'food');
  const [nota, setNota] = useState('');
  const [pagador, setPagador] = useState<PaidBy | null>(null);
  const [personal, setPersonal] = useState(false);
  const [cuenta, setCuenta] = useState<string | null>(null);

  const quien = pagador ?? yo;
  const cuentaElegida = cuenta ?? cuentaInicial;
  const valor = Number(monto.replace(',', '.'));
  const valido = Number.isFinite(valor) && valor > 0;

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (!valido) return;
    onRegistrar({
      type: 'expense',
      amount: Math.round(valor * 100) / 100,
      category: categoria,
      description: nota.trim() || getCategoryById(categoria)?.name || 'Gasto',
      date: toStableDateISO(format(new Date(), 'yyyy-MM-dd')),
      accountId: cuentaElegida,
      paidBy: quien,
      // Lo que pagan los dos no es de nadie en particular: sigue siendo de casa.
      ...(personal && quien !== 'both' ? { owner: quien } : {}),
    });
    setMonto('');
    setNota('');
    setPersonal(false);
  };

  const personas: { id: PaidBy; etiqueta: string }[] = [
    { id: 'me', etiqueta: etiquetas.me },
    { id: 'partner', etiqueta: etiquetas.partner },
    { id: 'both', etiqueta: 'Ambos' },
  ];

  return (
    <form className="esc-card esc-registro" onSubmit={enviar} aria-label="Registro rápido de un gasto">
      <div className="esc-head">
        <h2>Registro rápido</h2>
        <button type="button" className="esc-link" onClick={onMasOpciones}>Más opciones</button>
      </div>

      <label className="esc-monto">
        <span>{simboloDe(moneda)}</span>
        <input
          inputMode="decimal"
          placeholder="0.00"
          value={monto}
          onChange={e => setMonto(e.target.value.replace(/[^0-9.,]/g, ''))}
          aria-label="Monto del gasto"
        />
      </label>
      <div className="esc-atajos">
        {ATAJOS.map(a => (
          <button type="button" key={a} className={valor === a ? 'activo' : ''} onClick={() => setMonto(String(a))}>
            {simboloDe(moneda)} {a}
          </button>
        ))}
      </div>

      <div className="esc-campos">
        <select value={categoria} onChange={e => setCategoria(e.target.value)} aria-label="Categoría">
          {categorias.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </select>
        {cuentas.length > 1 && (
          <select value={cuentaElegida} onChange={e => setCuenta(e.target.value)} aria-label="Cuenta">
            {cuentas.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <input value={nota} onChange={e => setNota(e.target.value)} placeholder="Nota (opcional)" aria-label="Nota" />
      </div>

      <div className="esc-quien">
        <span>Pagó</span>
        <div className="esc-segmentos" role="group" aria-label="Quién pagó">
          {personas.map(p => (
            <button type="button" key={p.id} aria-pressed={quien === p.id} onClick={() => setPagador(p.id)}>
              {p.etiqueta}
            </button>
          ))}
        </div>
      </div>
      <label className="esc-check">
        <input
          type="checkbox"
          checked={personal && quien !== 'both'}
          disabled={quien === 'both'}
          onChange={e => setPersonal(e.target.checked)}
        />
        Es un gasto personal
      </label>

      <button type="submit" className="esc-boton esc-boton--fuerte" disabled={!valido}>
        {valido ? `Registrar ${formatCurrency(valor, moneda)}` : 'Registrar gasto'}
      </button>
      <span className="esc-suave esc-registro-fecha">Se anota con fecha de hoy</span>
    </form>
  );
}
