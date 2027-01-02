import { useMemo, useState } from 'react';
import { NotebookPen } from 'lucide-react';
import { Cierre, CurrencyType, Transaction } from '../types';
import { formatCurrency } from '../utils/calculations';
import { toBase, useFxRates, getMonedaBase, simboloDe } from '../utils/fx';
import { nombreCategoria } from '../utils/homeMobile';
import { useOwnerLabels } from '../utils/ownerLabels';
import { useMyOwnerRole } from '../utils/userIdentity';
import {
  Autor, LIMITE_MEJORA, TarjetaCierre, idMeta, idNota, mesAnterior, mesSiguiente,
  metaDe, nombreDelMes, notaDe, claveMes, resumenDelMes, tarjetaDelCierre,
} from '../utils/cierre';

/** Quien soy y como se llama la otra persona. */
function useDos() {
  // El rol nunca es «shared», aunque su tipo lo permita.
  const yo: Autor = useMyOwnerRole() === 'partner' ? 'partner' : 'me';
  const etiquetas = useOwnerLabels();
  const pareja: Autor = yo === 'me' ? 'partner' : 'me';
  return { yo, pareja, nombrePareja: etiquetas[pareja] };
}

function Notas({ cierres, mes }: { cierres: Cierre[]; mes: string }) {
  const { yo, pareja, nombrePareja } = useDos();
  const notas = [
    { quien: 'Tú', texto: notaDe(cierres, mes, yo) },
    { quien: nombrePareja, texto: notaDe(cierres, mes, pareja) },
  ].filter(n => n.texto);
  if (notas.length === 0) return null;
  return (
    <ul className="cierre-notas">
      {notas.map(n => (
        <li key={n.quien}><strong>{n.quien}:</strong> {n.texto}</li>
      ))}
    </ul>
  );
}

interface CierreCardProps {
  cierres: Cierre[];
  /** Movimientos ya en la moneda del hogar. */
  transacciones: Transaction[];
  moneda: string;
  mesVisto?: Date;
  /** Para colocar cada tipo de tarjeta en un sitio distinto. */
  solo?: NonNullable<TarjetaCierre>['tipo'];
  variante?: 'escritorio' | 'movil';
  /** Para respetar el modo «ocultar montos» de la pantalla movil. */
  formato?: (n: number) => string;
  /** Envoltorio de la rejilla del escritorio; sin tarjeta no se pinta. */
  className?: string;
  onAbrir: (mes: string) => void;
}

export function CierreCard({
  cierres, transacciones, moneda, mesVisto, solo, variante = 'escritorio', formato, className, onAbrir,
}: CierreCardProps) {
  const { yo, nombrePareja } = useDos();
  const fxRates = useFxRates();
  const tarjeta = tarjetaDelCierre(cierres, transacciones, new Date(), mesVisto || new Date(), yo);
  if (!tarjeta || (solo && tarjeta.tipo !== solo)) return null;

  const fmt = formato || ((n: number) => formatCurrency(n, moneda));
  const mes = nombreDelMes(tarjeta.mes);
  const meta = tarjeta.tipo === 'propositos' ? metaDe(cierres, tarjeta.mesEnCurso) : undefined;

  const titulo =
    tarjeta.tipo === 'cerrar' ? `Falta cerrar ${mes}`
      : tarjeta.tipo === 'propositos' ? `Propósitos de ${nombreDelMes(tarjeta.mesEnCurso)}`
        : `Cierre de ${mes}`;
  const boton =
    tarjeta.tipo === 'cerrar' ? 'Hacer el cierre'
      : tarjeta.tipo === 'propositos' ? `Ver el cierre de ${mes}`
        : 'Abrir el cierre';

  const card = (
    <section
      className={variante === 'movil' ? 'cl-card cierre-card' : 'dr-card cierre-card'}
      aria-label={titulo}
    >
      <div className="cierre-card-texto">
        <NotebookPen size={16} aria-hidden="true" />
        <div>
          <div className="dr-card-title">{titulo}</div>
          {tarjeta.tipo === 'cerrar' && (
            <div className="dr-card-sub">
              Cuánto entró, cuánto quedó, en qué se fue y qué mejorar.
              {tarjeta.parejaYaEscribio && ` ${nombrePareja} ya escribió lo suyo.`}
            </div>
          )}
          {tarjeta.tipo === 'propositos' && meta && (
            <div className="dr-card-sub">
              Meta de ahorro: {fmt(toBase(meta.meta!, meta.currency, fxRates))}
            </div>
          )}
          {tarjeta.tipo === 'ver' && !tarjeta.escrito && (
            <div className="dr-card-sub">Aún no has escrito nada de este mes.</div>
          )}
          {tarjeta.tipo !== 'cerrar' && <Notas cierres={cierres} mes={tarjeta.mes} />}
        </div>
      </div>
      <button
        type="button"
        className={variante === 'movil' ? 'cl-btn' : 'gl-add-btn'}
        onClick={() => onAbrir(tarjeta.mes)}
      >
        {boton}
      </button>
    </section>
  );

  return className ? <div className={className}>{card}</div> : card;
}

interface CierreModalProps {
  mes: string;
  cierres: Cierre[];
  /** Movimientos ya en la moneda del hogar. */
  transacciones: Transaction[];
  moneda: string;
  /** Si hay alguien mas en el hogar a quien esperar. */
  hayPareja: boolean;
  /** Devuelve false si no se pudo guardar, y la pantalla se queda abierta. */
  onGuardar: (cambios: Cierre[]) => Promise<boolean>;
  onRegistrarIngreso: (mes: string) => void;
  onCambiarMes: (mes: string) => void;
  onClose: () => void;
}

export function CierreModal({
  mes, cierres, transacciones, moneda, hayPareja, onGuardar, onRegistrarIngreso, onCambiarMes, onClose,
}: CierreModalProps) {
  const { yo, pareja, nombrePareja } = useDos();
  const fxRates = useFxRates();
  const fmt = (n: number) => formatCurrency(n, moneda);
  const r = useMemo(() => resumenDelMes(transacciones, mes), [transacciones, mes]);

  const siguiente = mesSiguiente(mes);
  const previo = mesAnterior(mes);
  const nombre = nombreDelMes(mes);
  const hayPrevio =
    transacciones.some(t => t.date.startsWith(previo)) || cierres.some(c => c.autor && c.mes === previo);
  const haySiguiente = siguiente < claveMes(new Date());

  const metaDelMes = metaDe(cierres, mes);
  const objetivo = metaDelMes ? toBase(metaDelMes.meta!, metaDelMes.currency, fxRates) : null;

  // Lo que habia al abrir. Solo se manda lo que cambie respecto de esto, para
  // no pisar la meta que la otra persona haya puesto mientras tanto.
  const [inicial] = useState(() => {
    const m = metaDe(cierres, siguiente);
    return {
      texto: notaDe(cierres, mes, yo),
      meta: m ? String(Math.round(toBase(m.meta!, m.currency, fxRates) * 100) / 100) : '',
    };
  });
  const [texto, setTexto] = useState(inicial.texto);
  const [meta, setMeta] = useState(inicial.meta);
  const [guardando, setGuardando] = useState(false);

  const cambiado = texto.trim() !== inicial.texto || meta !== inicial.meta;

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    const actualizado = new Date().toISOString();
    const cambios: Cierre[] = [];
    if (texto.trim() !== inicial.texto) {
      cambios.push({ id: idNota(mes, yo), mes, autor: yo, mejorar: texto.trim(), actualizado });
    }
    if (meta !== inicial.meta) {
      cambios.push({
        id: idMeta(siguiente),
        mes: siguiente,
        meta: Math.max(0, Number(meta) || 0),
        currency: getMonedaBase() as CurrencyType,
        actualizado,
      });
    }
    if (cambios.length === 0) { onClose(); return; }
    setGuardando(true);
    const ok = await onGuardar(cambios);
    setGuardando(false);
    if (ok) onClose();
  };

  const comparado = (() => {
    if (r.gastosMesAnterior === null) return null;
    const dif = r.gastos - r.gastosMesAnterior;
    if (Math.abs(dif) < 0.005) return `Lo mismo que en ${nombreDelMes(previo)}.`;
    return `${fmt(Math.abs(dif))} ${dif > 0 ? 'más' : 'menos'} que en ${nombreDelMes(previo)}.`;
  })();

  const contraMeta = (() => {
    if (objetivo === null) return `Para ${nombre} no había meta.`;
    const dif = r.quedo - objetivo;
    const base = `Meta: ${fmt(objetivo)}.`;
    if (Math.abs(dif) < 0.005) return `${base} Justo en la meta.`;
    return dif > 0 ? `${base} Cumplida, con ${fmt(dif)} de más.` : `${base} Faltaron ${fmt(-dif)}.`;
  })();

  const notaPareja = notaDe(cierres, mes, pareja);

  return (
    <div className="modal-overlay" onClick={() => { if (!cambiado) onClose(); }}>
      <div
        className="modal cierre-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cierre-titulo"
        onClick={e => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title" id="cierre-titulo">Cierre de {nombre} {mes.slice(0, 4)}</h2>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>

        {(hayPrevio || haySiguiente) && !cambiado && (
          <div className="cierre-meses">
            {hayPrevio ? (
              <button type="button" onClick={() => onCambiarMes(previo)}>← {nombreDelMes(previo)}</button>
            ) : <span />}
            {haySiguiente && (
              <button type="button" onClick={() => onCambiarMes(siguiente)}>{nombreDelMes(siguiente)} →</button>
            )}
          </div>
        )}

        <form onSubmit={guardar}>
          <section className="cierre-pregunta">
            <h3>1. ¿Cuánto entró?</h3>
            <div className="cierre-monto">{fmt(r.ingresos)}</div>
            {r.ingresos === 0 && (
              <div className="cierre-aviso" role="status">
                <span>No hay ingresos registrados en {nombre}, así que lo que quedó sale incompleto.</span>
                <button type="button" onClick={() => onRegistrarIngreso(mes)}>Registrar ingreso</button>
              </div>
            )}
          </section>

          <section className="cierre-pregunta">
            <h3>2. ¿Cuánto querían guardar y cuánto quedó?</h3>
            <div className={`cierre-monto ${r.quedo < 0 ? 'cierre-monto--rojo' : ''}`}>{fmt(r.quedo)}</div>
            <div className="cierre-detalle">{contraMeta}</div>
          </section>

          <section className="cierre-pregunta">
            <h3>3. ¿Cuánto gastaron?</h3>
            <div className="cierre-monto">{fmt(r.gastos)}</div>
            {comparado && <div className="cierre-detalle">{comparado}</div>}
            {r.mayores.length > 0 && (
              <ul className="cierre-mayores">
                {r.mayores.map(c => (
                  <li key={c.categoria}>
                    <span>{nombreCategoria(c.categoria)}</span>
                    <span>{fmt(c.monto)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="cierre-pregunta">
            <h3>4. ¿Qué van a mejorar?</h3>
            <label className="form-label" htmlFor="cierre-mejorar">Tú</label>
            <textarea
              id="cierre-mejorar"
              className="form-input"
              rows={3}
              maxLength={LIMITE_MEJORA}
              placeholder="Ej.: pedir comida a domicilio solo los viernes"
              value={texto}
              onChange={e => setTexto(e.target.value.slice(0, LIMITE_MEJORA))}
            />
            <div className="cierre-cuenta">{texto.length}/{LIMITE_MEJORA}</div>
            {(hayPareja || notaPareja) && (
              <div className="cierre-pareja">
                <div className="form-label">{nombrePareja}</div>
                <p>{notaPareja || 'Todavía no ha escrito.'}</p>
              </div>
            )}
          </section>

          <div className="cierre-meta">
            <label className="form-label" htmlFor="cierre-meta">
              Meta de ahorro para {nombreDelMes(siguiente)} ({simboloDe(getMonedaBase())})
            </label>
            <input
              id="cierre-meta"
              className="form-input"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={meta}
              onChange={e => setMeta(e.target.value)}
            />
          </div>

          <div className="modal-actions">
            <button type="button" className="cancel-btn" onClick={onClose}>Cancelar</button>
            <button type="submit" className="submit-btn" disabled={guardando}>
              {guardando ? 'Guardando...' : 'Guardar cierre'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
