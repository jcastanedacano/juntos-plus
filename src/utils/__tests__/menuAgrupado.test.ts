import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Sidebar, ViewType } from '../../components/Sidebar';

const nada = () => {};
const menu = (currentView: ViewType, isCollapsed = false) => {
  const html = renderToStaticMarkup(createElement(Sidebar, {
    currentView, isCollapsed, onViewChange: nada, onToggleCollapse: nada,
    onOpenSettings: nada, onOpenNotifications: nada, onOpenOwnerLabels: nada, onImportBcpPdf: nada,
  }));
  const textos = (clase: string) => [...html.matchAll(new RegExp(`<span class="${clase}">([^<]+)</span>`, 'g'))].map(m => m[1]);
  return {
    pantallas: textos('sidebar-nav-text'),
    grupos: [...html.matchAll(/<button type="button" class="sidebar-grupo-titulo"[^>]*><span>([^<]+)<\/span>/g)].map(m => m[1]),
  };
};

const TODAS = [
  'Dashboard', 'Transacciones', 'Crédito', 'Presupuestos', 'Recurrentes', 'Suscripciones', 'Metas', 'Ahorro',
  'Pareja', 'Alineación', 'Decidir juntos', 'Patrimonio', 'Recap anual', 'Importar', 'Notificaciones', 'Ajustes',
];

describe('el menu agrupado', () => {
  it('en el inicio solo muestra Dashboard y los cinco grupos', () => {
    const m = menu('dashboard');
    expect(m.pantallas).toEqual(['Dashboard']);
    expect(m.grupos).toEqual(['Mi dinero', 'Planificar', 'Nuestro dinero', 'Analizar', 'Configuración']);
  });

  it('abre el grupo de la pantalla en la que se esta', () => {
    expect(menu('recurring').pantallas).toEqual(
      ['Dashboard', 'Presupuestos', 'Recurrentes', 'Suscripciones', 'Metas', 'Ahorro']
    );
  });

  it('en modo iconos no esconde ninguna pantalla', () => {
    const m = menu('dashboard', true);
    expect(m.pantallas).toEqual(TODAS);
    expect(m.grupos).toEqual([]);
  });
});
