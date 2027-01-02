import { useState } from 'react';
import {
  LayoutDashboard,
  ArrowLeftRight,
  Target,
  Wallet,
  RefreshCw,
  CreditCard,
  Download,
  Settings,
  Sparkles,
  Landmark,
  Bell,
  Repeat,
  PiggyBank,
  Users,
  HeartHandshake,
  Scale,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Menu,
  X
} from 'lucide-react';

export type ViewType = 'dashboard' | 'transactions' | 'goals' | 'budgets' | 'recurring' | 'subscriptions' | 'savings' | 'networth' | 'recap' | 'credit' | 'alignment' | 'decisions' | 'settings';

interface SidebarProps {
  currentView: ViewType;
  onViewChange: (view: ViewType) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen?: boolean;
  onMobileClose?: () => void;
  onOpenImport?: () => void;
  onOpenSettings?: () => void;
  onOpenNotifications?: () => void;
  onOpenOwnerLabels?: () => void;
  onImportBcpPdf?: () => void;
}

type Entrada = { label: string; icon: typeof LayoutDashboard; vista?: ViewType; accion?: () => void };

// Las pantallas, agrupadas por lo que la pareja viene a hacer. «Dashboard»
// queda suelto arriba.
const inicio: Entrada = { vista: 'dashboard', label: 'Dashboard', icon: LayoutDashboard };

export function Sidebar({
  currentView,
  onViewChange,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onMobileClose,
  onOpenImport,
  onOpenSettings,
  onOpenNotifications,
  onOpenOwnerLabels,
  onImportBcpPdf,
}: SidebarProps) {
  const handleNavClick = (view: ViewType) => {
    onViewChange(view);
    if (onMobileClose) {
      onMobileClose();
    }
  };

  const handleAction = (action?: () => void) => {
    if (action) action();
    if (onMobileClose) onMobileClose();
  };

  const grupos: { titulo: string; entradas: Entrada[] }[] = [
    {
      titulo: 'Mi dinero',
      entradas: [
        { vista: 'transactions', label: 'Transacciones', icon: ArrowLeftRight },
        { vista: 'credit', label: 'Crédito', icon: CreditCard },
      ],
    },
    {
      titulo: 'Planificar',
      entradas: [
        { vista: 'budgets', label: 'Presupuestos', icon: Wallet },
        { vista: 'recurring', label: 'Recurrentes', icon: RefreshCw },
        { vista: 'subscriptions', label: 'Suscripciones', icon: Repeat },
        { vista: 'goals', label: 'Metas', icon: Target },
        { vista: 'savings', label: 'Ahorro', icon: PiggyBank },
      ],
    },
    {
      titulo: 'Nuestro dinero',
      entradas: [
        ...(onOpenOwnerLabels ? [{ accion: onOpenOwnerLabels, label: 'Pareja', icon: Users }] : []),
        { vista: 'alignment', label: 'Alineación', icon: HeartHandshake },
        { vista: 'decisions', label: 'Decidir juntos', icon: Scale },
      ],
    },
    {
      titulo: 'Analizar',
      entradas: [
        { vista: 'networth', label: 'Patrimonio', icon: Landmark },
        { vista: 'recap', label: 'Recap anual', icon: Sparkles },
      ],
    },
    {
      titulo: 'Configuración',
      entradas: [
        ...(onImportBcpPdf ? [{ accion: onImportBcpPdf, label: 'Importar', icon: Download }] : []),
        ...(onOpenNotifications ? [{ accion: onOpenNotifications, label: 'Notificaciones', icon: Bell }] : []),
        ...(onOpenSettings ? [{ accion: onOpenSettings, label: 'Ajustes', icon: Settings }] : []),
      ],
    },
  ];

  // Sin tocar nada, solo queda abierto el grupo de la pantalla actual. En modo
  // iconos no hay titulos que plegar: se ven todas.
  const [elegidos, setElegidos] = useState<Record<string, boolean>>({});
  const soloIconos = isCollapsed && !isMobileOpen;

  const entrada = ({ label, icon: Icon, vista, accion }: Entrada) => {
    const activa = vista !== undefined && currentView === vista;
    return (
      <button
        key={label}
        className={`sidebar-nav-item ${activa ? 'active' : ''}`}
        onClick={() => (vista ? handleNavClick(vista) : handleAction(accion))}
        title={isCollapsed ? label : undefined}
      >
        <Icon className="sidebar-nav-icon" size={18} />
        <span className="sidebar-nav-text">{label}</span>
        {activa && <span className="sidebar-nav-dot" aria-hidden="true" />}
      </button>
    );
  };

  return (
    <>
      {/* Mobile Overlay */}
      <div
        className={`sidebar-overlay ${isMobileOpen ? 'visible' : ''}`}
        onClick={onMobileClose}
      />

      {/* Sidebar */}
      <aside className={`sidebar ${isCollapsed ? 'collapsed' : 'expanded'} ${isMobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <span className="sidebar-brand-mark" aria-hidden="true">J</span>
            <span className="sidebar-logo-text">
              Juntos<span className="sidebar-logo-plus">+1</span>
            </span>
          </div>

          <button
            className="sidebar-toggle desktop-only"
            onClick={onToggleCollapse}
            title={isCollapsed ? 'Expandir menú' : 'Colapsar menú'}
            aria-label={isCollapsed ? 'Expandir menú' : 'Colapsar menú'}
          >
            {isCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>

          {isMobileOpen && (
            <button
              className="sidebar-toggle mobile-only"
              onClick={onMobileClose}
              aria-label="Cerrar menú"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav">
          {entrada(inicio)}
          {grupos.filter(g => g.entradas.length > 0).map(g => {
            const abierto = soloIconos
              || (elegidos[g.titulo] ?? g.entradas.some(e => e.vista === currentView));
            return (
              <div key={g.titulo} className="sidebar-grupo">
                {!soloIconos && (
                  <button
                    type="button"
                    className="sidebar-grupo-titulo"
                    aria-expanded={abierto}
                    onClick={() => setElegidos(previos => ({ ...previos, [g.titulo]: !abierto }))}
                  >
                    <span>{g.titulo}</span>
                    <ChevronDown size={14} aria-hidden="true" />
                  </button>
                )}
                {abierto && g.entradas.map(entrada)}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {!isCollapsed && (
            <div className="sidebar-version">
              Juntos<span className="sidebar-version-plus">+1</span>
              <span className="sidebar-version-sep">·</span>
              v3.1
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

// Mobile menu button component
export function MobileMenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="mobile-menu-btn" onClick={onClick}>
      <Menu size={20} />
    </button>
  );
}
