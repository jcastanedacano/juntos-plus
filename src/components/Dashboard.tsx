import { useMemo, useState } from 'react';
import { Transaction, SavingsGoal, Account, RecurringTransaction, Budget, HogarConfig, Cierre, TransactionType } from '../types';
import { useFxRates, projectToBase, projectRecurringToBase, projectBudgetsToBase, projectGoalsToBase } from '../utils/fx';
import {
  MonthlyPlan,
  calculateHealthScore,
  calculateCashflowForecast,
  calculateDisponibleReal,
  calculateRule503020,
  calculateMonthEndForecast,
  calculateHeatmapData,
  calculateStatistics,
  calculatePreviousMonthStats,
} from '../utils/calculations';
import { gastoPorCategoria, limiteDelMes, proximosPagos, serieMensual } from '../utils/escritorio';
import { FranjaAvisos, SaldoCard, PulsoCard, FlujoCard } from './escritorio/Cabecera';
import { CategoriasCard, MetasCard, RegistroRapido } from './escritorio/Centro';
import { ActividadCard, TarjetaCard, LimiteCard } from './escritorio/Pie';
import type { ViewType } from './Sidebar';
import { FinancialHealthScore } from './FinancialHealthScore';
import { CashflowForecast } from './CashflowForecast';
import { TopSpendingCard } from './dashboard/TopSpendingCard';
import { CalendarHeatmap } from './CalendarHeatmap';
import { SubscriptionsPanel } from './dashboard/SubscriptionsPanel';
import { Rule503020Card } from './dashboard/Rule503020Card';
import { InsightsRow } from './dashboard/InsightsRow';
import { OwnershipSplitCard } from './dashboard/OwnershipSplitCard';
import { MesadaCard } from './dashboard/MesadaCard';
import { WalletSection } from './WalletSection';
import { CierreCard } from './CierreMes';

interface DashboardProps {
  transactions: Transaction[];
  goals: SavingsGoal[];
  accounts: Account[];
  currency: string;
  monthlyPlan: MonthlyPlan;
  recurring?: RecurringTransaction[];
  selectedMonth?: Date;
  budgets?: Budget[];
  hogarConfig?: HogarConfig;
  onSaveHogarConfig?: (parcial: HogarConfig) => void;
  onRefresh?: () => void;
  onAddAccount?: () => void;
  onEditAccount?: (account: Account) => void;
  onDeleteAccount?: (id: string) => void;
  onAdjustBalance?: (accountId: string, newBalance: number) => void;
  onQuickReconcile?: () => void;
  onNavigate: (vista: ViewType) => void;
  onNuevoMovimiento: (tipo: TransactionType) => void;
  onRegistrarGasto: (movimiento: Omit<Transaction, 'id'>) => void;
  onEditarMovimiento: (movimiento: Transaction) => void;
  onNuevaMeta: () => void;
  cierres?: Cierre[];
  onAbrirCierre?: (mes: string) => void;
}

// Si cada quien dejo abierto el detalle, se respeta al volver.
const CLAVE_DETALLE = 'juntos:inicioDetalle';
const detalleGuardado = (): boolean => {
  try { return localStorage.getItem(CLAVE_DETALLE) === 'abierto'; } catch { return false; }
};

export function Dashboard({
  transactions,
  goals,
  accounts,
  currency,
  monthlyPlan,
  recurring = [],
  selectedMonth,
  budgets = [],
  hogarConfig = {},
  onSaveHogarConfig,
  onRefresh,
  onAddAccount,
  onEditAccount,
  onDeleteAccount,
  onAdjustBalance,
  onQuickReconcile,
  onNavigate,
  onNuevoMovimiento,
  onRegistrarGasto,
  onEditarMovimiento,
  onNuevaMeta,
  cierres = [],
  onAbrirCierre,
}: DashboardProps) {
  // ─── Currency normalization ──────────────────────────────────────
  // Cada movimiento, recurrente, presupuesto y meta se proyecta a la moneda
  // del hogar con las tasas configurables. La etiqueta de moneda original se
  // conserva en cada fila para la vista de tabla; aqui se alimentan numeros
  // ya convertidos a los calculos que asumen una sola moneda.
  //
  // recurringBase se hacia a mano y asumia PEN como base siempre --«r.currency
  // === 'PEN'» para decidir si ya estaba en la base--, asi que en un hogar en
  // otra moneda un recurrente en soles se daba por bueno sin convertir. Ahora
  // usa el mismo proyector que transacciones, que mira la base real.
  const fxRates = useFxRates();
  const txnsBase = useMemo(
    () => projectToBase(transactions, fxRates),
    [transactions, fxRates]
  );
  const recurringBase = useMemo(
    () => projectRecurringToBase(recurring, fxRates),
    [recurring, fxRates]
  );
  // budgets y goals nunca se proyectaban: los calculos sumaban su
  // importe en crudo, ignorando su moneda si traian una distinta a la base.
  const budgetsBase = useMemo(
    () => projectBudgetsToBase(budgets, fxRates),
    [budgets, fxRates]
  );
  const goalsBase = useMemo(
    () => projectGoalsToBase(goals, fxRates),
    [goals, fxRates]
  );

  // ─── Computed data (always on dominant-currency slice) ────────────
  const disponibleReal = useMemo(
    () => calculateDisponibleReal(recurringBase, goalsBase, txnsBase, selectedMonth),
    [recurringBase, goalsBase, txnsBase, selectedMonth]
  );
  const rule503020 = useMemo(
    () => calculateRule503020(recurringBase, budgetsBase, goalsBase, txnsBase, selectedMonth),
    [recurringBase, budgetsBase, goalsBase, txnsBase, selectedMonth]
  );
  const monthEndForecast = useMemo(
    () => calculateMonthEndForecast(txnsBase, recurringBase, currency, selectedMonth),
    [txnsBase, recurringBase, currency, selectedMonth]
  );

  const heatmapData = useMemo(
    () => calculateHeatmapData(txnsBase, selectedMonth),
    [txnsBase, selectedMonth]
  );
  const healthScore = useMemo(
    () => calculateHealthScore(txnsBase, goalsBase, selectedMonth, budgetsBase),
    [txnsBase, goalsBase, selectedMonth, budgetsBase]
  );
  const cashflowData = useMemo(
    () => calculateCashflowForecast(txnsBase, recurringBase, selectedMonth),
    [txnsBase, recurringBase, selectedMonth]
  );

  // Ingresos y gastos del mes salen de los importes ya convertidos: sumar los
  // originales contaba un dolar como un sol.
  const mes = useMemo(() => selectedMonth || new Date(), [selectedMonth]);
  const stats = useMemo(() => calculateStatistics(txnsBase, mes), [txnsBase, mes]);
  const previousStats = useMemo(() => calculatePreviousMonthStats(txnsBase, mes), [txnsBase, mes]);
  const serie = useMemo(() => serieMensual(txnsBase, mes), [txnsBase, mes]);
  const categorias = useMemo(() => gastoPorCategoria(txnsBase, mes), [txnsBase, mes]);
  const limite = useMemo(() => limiteDelMes(budgetsBase, txnsBase, mes), [budgetsBase, txnsBase, mes]);
  const proximos = useMemo(() => proximosPagos(recurringBase), [recurringBase]);
  const tarjetas = accounts.filter(a => a.type === 'credit');

  const [verDetalle, setVerDetalle] = useState(detalleGuardado);
  const alternarDetalle = () => {
    setVerDetalle(!verDetalle);
    try { localStorage.setItem(CLAVE_DETALLE, verDetalle ? 'cerrado' : 'abierto'); } catch { /* sin almacenamiento */ }
  };

  // Las cuentas viven en el detalle: hay que abrirlo antes de bajar hasta ellas.
  const verCuentas = () => {
    setVerDetalle(true);
    setTimeout(() => document.getElementById('esc-cuentas')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  return (
    <div className="esc">
      <div className="esc-grid">
        <div className="esc-12">
          <FranjaAvisos
            proximos={proximos}
            disponible={disponibleReal}
            balanceDelMes={stats.balance}
            sinMovimientos={stats.totalIncome === 0 && stats.totalExpenses === 0}
            mes={mes}
            moneda={currency}
            onVerRecurrentes={() => onNavigate('recurring')}
            onActualizar={onRefresh}
          />
        </div>

        {onAbrirCierre && (
          <CierreCard
            className="esc-12"
            cierres={cierres}
            transacciones={txnsBase}
            moneda={currency}
            mesVisto={selectedMonth}
            onAbrir={onAbrirCierre}
          />
        )}

        <div className="esc-saldo-celda">
          <SaldoCard
            disponible={disponibleReal}
            pronostico={monthEndForecast}
            cuentas={accounts}
            moneda={currency}
            mes={mes}
            onGasto={() => onNuevoMovimiento('expense')}
            onIngreso={() => onNuevoMovimiento('income')}
            onAjustar={onQuickReconcile}
            onEditarCuenta={onEditAccount}
            onAgregarCuenta={onAddAccount}
            onVerCuentas={verCuentas}
          />
        </div>
        <div className="esc-pulso-celda">
          <PulsoCard
            actual={stats}
            anterior={previousStats}
            movimientos={transactions}
            moneda={currency}
            mes={mes}
          />
        </div>
        <div className="esc-flujo-celda">
          <FlujoCard serie={serie} moneda={currency} />
        </div>

        <div className="esc-12">
          <InsightsRow
            transactions={txnsBase}
            recurring={recurringBase}
            budgets={budgetsBase}
            goals={goals}
            selectedMonth={selectedMonth}
            disponible={disponibleReal}
            onCreateGoal={onNuevaMeta}
            ocultarSiVacio
          />
        </div>

        <div className="esc-tercio">
          <CategoriasCard
            total={categorias.total}
            porciones={categorias.porciones}
            moneda={currency}
            onVerMovimientos={() => onNavigate('transactions')}
          />
        </div>
        <div className="esc-tercio">
          <MetasCard
            metas={goalsBase}
            moneda={currency}
            onNueva={onNuevaMeta}
            onVerTodas={() => onNavigate('goals')}
          />
        </div>
        <div className="esc-tercio esc-tercio--registro">
          <RegistroRapido
            cuentas={accounts}
            moneda={currency}
            onRegistrar={onRegistrarGasto}
            onMasOpciones={() => onNuevoMovimiento('expense')}
          />
        </div>

        <div className="esc-actividad-celda">
          <ActividadCard
            movimientos={transactions}
            cuentas={accounts}
            moneda={currency}
            onEditar={onEditarMovimiento}
            onVerTodos={() => onNavigate('transactions')}
          />
        </div>
        <div className="esc-lateral">
          <TarjetaCard tarjetas={tarjetas} moneda={currency} onVerCredito={() => onNavigate('credit')} />
          <LimiteCard
            limite={limite}
            moneda={currency}
            diasRestantes={disponibleReal.diasRestantes}
            onPresupuestos={() => onNavigate('budgets')}
          />
        </div>
      </div>

      <div className="esc-detalle-cabecera">
        <h2 className="esc-detalle-titulo">Más detalle</h2>
        <button type="button" className="esc-detalle-btn" aria-expanded={verDetalle} onClick={alternarDetalle}>
          {verDetalle ? 'Ocultar' : 'Ver cuentas, proyección y análisis'}
        </button>
      </div>
      {verDetalle && (
      <div className="dash-12">
      {/* ═══ Cuentas: alta, edicion y ajuste de saldos ═══ */}
      <div className="dash-col-12" id="esc-cuentas">
        <WalletSection
          accounts={accounts}
          currency={currency as any}
          onAddAccount={onAddAccount}
          onEditAccount={onEditAccount}
          onDeleteAccount={onDeleteAccount}
          onAdjustBalance={onAdjustBalance}
          onQuickReconcile={onQuickReconcile}
        />
      </div>

      {/* ═══ Row 2: Cashflow — full width ═══ */}
      <div className="dash-col-12">
        <CashflowForecast data={cashflowData} currency={currency} transactions={txnsBase} />
      </div>

      {/* ═══ Row 3: 50/30/20 (4 col) + Top "Lo que más pagas" (4 col) + Score (4 col) ═══ */}
      <div className="dash-col-4">
        <Rule503020Card result={rule503020} currency={currency} />
      </div>
      <div className="dash-col-4">
        <TopSpendingCard
          transactions={transactions}
          recurring={recurring}
          currency={currency}
          selectedMonth={selectedMonth}
        />
      </div>
      <div className="dash-col-4">
        <FinancialHealthScore score={healthScore} />
      </div>

      {/* ═══ Row 3.5: Ownership split (compartido vs individual) ═══ */}
      <div className="dash-col-12">
        <OwnershipSplitCard
          transactions={txnsBase}
          currency="PEN"
          selectedMonth={selectedMonth}
        />
      </div>

      {/* ═══ Row 3.6: Mesada de cada persona ═══ */}
      {onSaveHogarConfig && (
        <div className="dash-col-12">
          <MesadaCard
            transacciones={txnsBase}
            config={hogarConfig}
            moneda={currency}
            mes={selectedMonth}
            onGuardar={onSaveHogarConfig}
          />
        </div>
      )}

      {/* ═══ Row 5: Suscripciones — full width ═══ */}
      <div className="dash-col-12">
        <SubscriptionsPanel
          transactions={transactions}
          recurring={recurring}
          currency={currency}
          selectedMonth={selectedMonth}
        />
      </div>

      {/* ═══ Row 7: Mapa de calor de los ultimos 3 meses ═══ */}
      <div className="dash-col-12">
        <CalendarHeatmap data={heatmapData} currency={currency} />
      </div>

      </div>
      )}
    </div>
  );
}
