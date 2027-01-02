// Fila de arriba del escritorio: franja de avisos, disponible real con las
// cuentas dentro, pulso del mes y entra/sale por mes.
import { useMemo, useState } from 'react';
import { CalendarClock, Gauge, Minus, Plus, RefreshCw, Scale } from 'lucide-react';
import { Account, Statistics, Transaction } from '../../types';
import { DisponibleRealBreakdown, MonthEndForecast, esMesCerrado, formatCurrency } from '../../utils/calculations';
import { getCurrencyBreakdown } from '../../utils/currencyBreakdown';
import { MesDeFlujo, PagoProximo } from '../../utils/escritorio';
import { useFxRates } from '../../utils/fx';
import { localeActual, simboloDe } from '../../utils/fxTasas';
import { parseDateOnly } from '../../utils/stableDate';

const nombreMes = (mes: Date): string => mes.toLocaleDateString('es-PE', { month: 'long' });
/** En medio de una frase el mes va en minuscula. */
const enFrase = (mes: Date): string => nombreMes(mes).toLowerCase();
const conSigno = (n: number, moneda: string): string =>
  `${n >= 0 ? '+' : '−'}${formatCurrency(Math.abs(n), moneda)}`;
const cuando = (dias: number): string => (dias === 0 ? 'Hoy' : dias === 1 ? 'Mañana' : `En ${dias} días`);

// ─── Franja de avisos ────────────────────────────────────────────────────

interface FranjaProps {
  proximos: PagoProximo[];
  disponible: DisponibleRealBreakdown;
  balanceDelMes: number;
  /** Todavia no hay nada anotado: un balance en cero no es un dato. */
  sinMovimientos?: boolean;
  mes: Date;
  moneda: string;
  onVerRecurrentes: () => void;
  onActualizar?: () => Promise<void> | void;
}

export function FranjaAvisos({
  proximos, disponible, balanceDelMes, sinMovimientos, mes, moneda, onVerRecurrentes, onActualizar,
}: FranjaProps) {
  const [actualizando, setActualizando] = useState(false);
  const cerrado = esMesCerrado(mes);
  const primero = proximos[0];
  const { disponibleAjustado, diasRestantes, disponiblePorDia } = disponible;
  const sinIngresos = disponible.totalIngresos === 0 && disponibleAjustado < 0;

  const actualizar = async () => {
    if (!onActualizar || actualizando) return;
    setActualizando(true);
    try {
      await onActualizar();
    } finally {
      setActualizando(false);
    }
  };

  return (
    <div className="esc-card esc-franja">
      <button type="button" className="esc-aviso esc-aviso--boton" onClick={onVerRecurrentes}>
        <CalendarClock size={15} aria-hidden="true" />
        {primero ? (
          <span>
            <span className={`esc-chip ${primero.enDias <= 1 ? 'esc-chip--alerta' : ''}`}>
              {cuando(primero.enDias)}
            </span>{' '}
            {primero.descripcion} · <strong>{formatCurrency(primero.monto, moneda)}</strong>
            {proximos.length > 1 && <span className="esc-suave"> y {proximos.length - 1} más esta semana</span>}
          </span>
        ) : (
          <span className="esc-suave">Sin pagos recurrentes en los próximos 7 días</span>
        )}
      </button>

      <div className="esc-aviso">
        <Gauge size={15} aria-hidden="true" />
        {cerrado ? (
          <span>{nombreMes(mes)} ya cerró</span>
        ) : sinIngresos ? (
          <span>
            Faltan los ingresos de {enFrase(mes)}:{' '}
            <strong>{formatCurrency(-disponibleAjustado, moneda)}</strong> por cubrir
          </span>
        ) : disponibleAjustado < 0 ? (
          <span>
            Van <strong className="esc-mal">{formatCurrency(-disponibleAjustado, moneda)}</strong> por encima de lo disponible
          </span>
        ) : diasRestantes > 0 ? (
          <span>
            Pueden gastar <strong>{formatCurrency(disponiblePorDia, moneda)}</strong> por día
            <span className="esc-suave"> · quedan {diasRestantes} {diasRestantes === 1 ? 'día' : 'días'}</span>
          </span>
        ) : (
          <span>Último día: quedan <strong>{formatCurrency(disponibleAjustado, moneda)}</strong></span>
        )}
      </div>

      <div className="esc-aviso">
        <Scale size={15} aria-hidden="true" />
        {sinMovimientos && !cerrado ? (
          <span className="esc-suave">Sin movimientos en {enFrase(mes)} todavía</span>
        ) : (
          <span>
            Balance del mes{' '}
            <strong className={balanceDelMes >= 0 ? 'esc-bien' : 'esc-mal'}>{conSigno(balanceDelMes, moneda)}</strong>
          </span>
        )}
      </div>

      {onActualizar && (
        <button type="button" className="esc-link esc-franja-fin" onClick={actualizar} disabled={actualizando}
          aria-label="Actualizar datos" title="Actualizar datos">
          <RefreshCw size={13} aria-hidden="true" className={actualizando ? 'esc-girando' : ''} />
          <span className="esc-franja-fin-texto">{actualizando ? 'Actualizando...' : 'Actualizar datos'}</span>
        </button>
      )}
    </div>
  );
}

// ─── Disponible real, con las cuentas dentro ─────────────────────────────

interface SaldoProps {
  disponible: DisponibleRealBreakdown;
  pronostico: MonthEndForecast;
  cuentas: Account[];
  moneda: string;
  mes: Date;
  onGasto: () => void;
  onIngreso: () => void;
  onAjustar?: () => void;
  onEditarCuenta?: (cuenta: Account) => void;
  onAgregarCuenta?: () => void;
  onVerCuentas: () => void;
}

export function SaldoCard({
  disponible, pronostico, cuentas, moneda, mes,
  onGasto, onIngreso, onAjustar, onEditarCuenta, onAgregarCuenta, onVerCuentas,
}: SaldoProps) {
  const cerrado = esMesCerrado(mes);
  const fin = pronostico.projectedMonthEndBalance;
  // En un mes cerrado ya no hay nada «disponible»: se enseña lo que quedó, la
  // misma cuenta del cierre de mes. El disponible real usa los recurrentes y
  // presupuestos de hoy y no dice nada de un mes pasado.
  const monto = cerrado ? fin : disponible.disponibleAjustado;
  const negativo = monto < 0;
  // Sin ningun ingreso, el negativo es lo que falta cubrir, no un sobregasto.
  const sinIngresos = !cerrado && negativo && disponible.totalIngresos === 0;
  const alerta = negativo && !sinIngresos;
  const [entero, centimos] = Math.abs(monto).toFixed(2).split('.');

  // Con el mes en curso las tres partes salen de la misma cuenta que la cifra:
  // gastado + comprometido + libre suman los ingresos.
  const gastado = cerrado
    ? Math.max(pronostico.expensesToDate, 0)
    : disponible.fijosPagados + disponible.variableEjecutado;
  const comprometido = cerrado
    ? 0
    : disponible.comprometido - disponible.fijosPagados + disponible.ahorroMetas;
  const libre = Math.max(monto, 0);
  const total = gastado + comprometido + libre || 1;

  // El servidor crea una «Cuenta Principal» en cero al empezar: enseñarla como
  // saldo real parece un fallo de sincronizacion.
  const sinConfigurar = cuentas.length === 0 || (
    cuentas.length === 1 && cuentas[0].id === 'default' && cuentas[0].balance === 0
    && !cuentas[0].bank && !cuentas[0].lastFourDigits
  );

  return (
    <section className="esc-card esc-saldo" aria-label={cerrado ? 'Resultado del mes' : 'Disponible real'}>
      <div className="esc-saldo-titulo">
        {cerrado ? `Lo que quedó · ${nombreMes(mes)}`
          : sinIngresos ? 'Disponible real · faltan los ingresos'
            : 'Disponible real · queda este mes'}
      </div>
      <div className={`esc-saldo-monto ${alerta ? 'esc-saldo-monto--mal' : ''}`}>
        {negativo ? '−' : ''}{simboloDe(moneda)} {Number(entero).toLocaleString(localeActual())}
        <small>.{centimos}</small>
      </div>
      <p className="esc-saldo-nota">
        {cerrado ? 'Ingresos menos gastos registrados, igual que en el cierre de mes.' : sinIngresos ? (
          `Todavía no hay ingresos en ${enFrase(mes)}. Anota uno, o crea un ingreso recurrente, para ver cuánto queda.`
        ) : (
          <>
            Después de lo comprometido y tus metas. A este ritmo terminarás {enFrase(mes)} con{' '}
            <strong>{conSigno(fin, moneda)}</strong>.
          </>
        )}
      </p>

      <div className="esc-barra" aria-hidden="true">
        <span className={alerta ? 'esc-barra-mal' : 'esc-barra-gastado'} style={{ width: `${(gastado / total) * 100}%` }} />
        <span className="esc-barra-comprometido" style={{ width: `${(comprometido / total) * 100}%` }} />
        <span className="esc-barra-libre" style={{ width: `${(libre / total) * 100}%` }} />
      </div>
      <div className="esc-leyenda">
        <span><i className={alerta ? 'esc-barra-mal' : 'esc-barra-gastado'} />Gastado {formatCurrency(gastado, moneda)}</span>
        {!cerrado && <span><i className="esc-barra-comprometido" />Comprometido {formatCurrency(comprometido, moneda)}</span>}
        {sinIngresos ? null : negativo
          ? <span><i className="esc-barra-mal" />{cerrado ? 'Gastado de más' : 'Sobregasto'} {formatCurrency(-monto, moneda)}</span>
          : <span><i className="esc-barra-libre" />{cerrado ? 'Quedó' : 'Libre'} {formatCurrency(libre, moneda)}</span>}
      </div>

      <div className="esc-saldo-acciones">
        <button type="button" className="esc-saldo-btn esc-saldo-btn--principal" onClick={onGasto}>
          <Minus size={14} aria-hidden="true" /> Gasto
        </button>
        <button type="button" className="esc-saldo-btn" onClick={onIngreso}>
          <Plus size={14} aria-hidden="true" /> Ingreso
        </button>
        {onAjustar && !sinConfigurar && (
          <button type="button" className="esc-saldo-btn" onClick={onAjustar}>Ajustar saldos</button>
        )}
      </div>

      <div className="esc-saldo-cuentas-head">
        <span>Cuentas</span>
        <button type="button" onClick={onVerCuentas}>Ver todas</button>
      </div>
      {sinConfigurar ? (
        <button type="button" className="esc-cuenta esc-cuenta--vacia" onClick={onAgregarCuenta}>
          Agrega tus cuentas para ver sus saldos aquí
        </button>
      ) : (
        <div className="esc-cuentas">
          {cuentas.slice(0, 3).map(c => (
            <button type="button" key={c.id} className="esc-cuenta" onClick={() => onEditarCuenta?.(c)}>
              <span className="esc-cuenta-nombre">{c.name}</span>
              <span className="esc-cuenta-tipo">{c.type === 'credit' ? 'Deuda' : 'Saldo'}</span>
              <span className="esc-cuenta-monto">{formatCurrency(c.balance, moneda)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Pulso del mes ───────────────────────────────────────────────────────

interface PulsoProps {
  actual: Statistics;
  anterior: Statistics;
  /** Sin convertir: para decir cuanto del mes entro en otra moneda. */
  movimientos: Transaction[];
  moneda: string;
  mes: Date;
}

export function PulsoCard({ actual, anterior, movimientos, moneda, mes }: PulsoProps) {
  const tasas = useFxRates();
  const otras = useMemo(() => {
    const delMes = movimientos.filter(t => {
      const d = parseDateOnly(t.date);
      return !isNaN(d.getTime()) && d.getFullYear() === mes.getFullYear() && d.getMonth() === mes.getMonth();
    });
    return getCurrencyBreakdown(delMes).filter(b => b.currency !== moneda);
  }, [movimientos, moneda, mes]);

  const cambio = (ahora: number, antes: number) => (antes > 0 ? ((ahora - antes) / antes) * 100 : null);
  const ahorro = (s: Statistics) => (s.totalIncome > 0 ? ((s.totalIncome - s.totalExpenses) / s.totalIncome) * 100 : 0);
  // Un mes sin anotaciones no «bajo 100%», y sin ingresos no hay tasa.
  const vacio = actual.totalIncome === 0 && actual.totalExpenses === 0;
  const puntos = anterior.totalIncome > 0 && actual.totalIncome > 0 ? ahorro(actual) - ahorro(anterior) : null;
  const dec = (n: number) => n.toLocaleString(localeActual(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const pastilla = (valor: number | null, buenoSiSube: boolean, unidad = '%') => {
    if (valor === null) return <span className="esc-delta">sin dato</span>;
    const bueno = valor === 0 ? '' : (valor > 0) === buenoSiSube ? 'esc-delta--bien' : 'esc-delta--mal';
    return <span className={`esc-delta ${bueno}`}>{valor >= 0 ? '▲' : '▼'} {Math.abs(valor).toFixed(1)}{unidad}</span>;
  };

  return (
    <section className="esc-card esc-pulso" aria-label="Pulso del mes">
      <div className="esc-head">
        <h2>Pulso del mes</h2>
        <span className="esc-suave">{vacio ? 'aún sin movimientos' : 'vs. mes anterior'}</span>
      </div>
      <div className="esc-pulso-fila">
        <span>Ingresos</span>
        <strong>{formatCurrency(actual.totalIncome, moneda)}</strong>
        {!vacio && pastilla(cambio(actual.totalIncome, anterior.totalIncome), true)}
      </div>
      <div className="esc-pulso-fila">
        <span>Gastos</span>
        <strong>{formatCurrency(actual.totalExpenses, moneda)}</strong>
        {!vacio && pastilla(cambio(actual.totalExpenses, anterior.totalExpenses), false)}
      </div>
      <div className="esc-pulso-fila">
        <span>Tasa de ahorro</span>
        <strong>{actual.totalIncome > 0 ? `${ahorro(actual).toFixed(1)}%` : '--'}</strong>
        {!vacio && pastilla(puntos, true, ' pts')}
      </div>
      <div className="esc-pulso-pie">
        <span title="Editable en Pareja">TC {simboloDe(moneda)} {dec(tasas.USD)} / USD</span>
        {otras.map(b => (
          <span key={b.currency}>
            {b.expense > 0 && <>{formatCurrency(b.expense, b.currency)} en gastos </>}
            {b.income > 0 && <>{formatCurrency(b.income, b.currency)} en ingresos </>}
            ya convertidos
          </span>
        ))}
      </div>
    </section>
  );
}

// ─── Entra y sale, mes a mes ─────────────────────────────────────────────

export function FlujoCard({ serie, moneda }: { serie: MesDeFlujo[]; moneda: string }) {
  const [elegido, setElegido] = useState<string | null>(null);
  const activo = serie.find(m => m.clave === elegido) ?? serie[serie.length - 1];
  const tope = Math.max(1, ...serie.flatMap(m => [m.ingresos, m.gastos]));
  const alto = (v: number) => (v > 0 ? `${Math.max((v / tope) * 100, 3)}%` : '0%');

  return (
    <section className="esc-card esc-flujo" aria-label="Ingresos y gastos por mes">
      <div className="esc-head">
        <h2>Entra y sale</h2>
        <span className="esc-leyenda-flujo">
          <i className="esc-flujo-ingreso" />Ingresos <i className="esc-flujo-gasto" />Gastos
        </span>
      </div>
      <div className="esc-flujo-grafico">
        {serie.map(m => (
          <button
            type="button"
            key={m.clave}
            className={`esc-flujo-mes ${m.clave === activo.clave ? 'activo' : ''}`}
            onClick={() => setElegido(m.clave)}
            aria-pressed={m.clave === activo.clave}
            aria-label={`${m.etiqueta}: ingresos ${formatCurrency(m.ingresos, moneda)}, gastos ${formatCurrency(m.gastos, moneda)}`}
          >
            <span className="esc-flujo-barras" aria-hidden="true">
              <span className="esc-flujo-ingreso" style={{ height: alto(m.ingresos) }} />
              <span className="esc-flujo-gasto" style={{ height: alto(m.gastos) }} />
            </span>
            <span className="esc-flujo-etiqueta">{m.etiqueta}</span>
          </button>
        ))}
      </div>
      <div className="esc-flujo-pie">
        <strong>{activo.etiqueta}</strong>
        <span className="esc-bien">+{formatCurrency(activo.ingresos, moneda)}</span>
        <span>−{formatCurrency(activo.gastos, moneda)}</span>
      </div>
    </section>
  );
}
