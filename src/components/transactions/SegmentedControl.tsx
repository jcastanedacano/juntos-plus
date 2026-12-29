import { useMemo } from 'react';
import { Transaction } from '../../types';
import { estiloPildora, usePildora } from '../../hooks/usePildora';

type TabValue = 'all' | 'income' | 'expense';

interface SegmentedControlProps {
  value: TabValue;
  onChange: (value: TabValue) => void;
  transactions: Transaction[];
}

const tabs: { value: TabValue; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'income', label: 'Ingresos' },
  { value: 'expense', label: 'Gastos' },
];

export function SegmentedControl({ value, onChange, transactions }: SegmentedControlProps) {
  const counts = useMemo(() => ({
    all: transactions.length,
    income: transactions.filter((t) => t.type === 'income').length,
    expense: transactions.filter((t) => t.type === 'expense').length,
  }), [transactions]);

  const { ref, caja } = usePildora<HTMLDivElement>(value);

  return (
    <div
      ref={ref}
      className={`txn-segmented ${caja ? 'con-pildora' : ''}`}
      role="tablist"
      aria-label="Filtrar por tipo"
    >
      {caja && <span className="pildora txn-segmented-indicator" aria-hidden="true" style={estiloPildora(caja)} />}
      {tabs.map((tab) => (
        <button
          key={tab.value}
          role="tab"
          aria-selected={value === tab.value}
          className={`txn-segmented-tab ${value === tab.value ? 'txn-segmented-tab--active' : ''}`}
          onClick={() => onChange(tab.value)}
        >
          {tab.label}
          <span className="txn-segmented-count">{counts[tab.value]}</span>
        </button>
      ))}
    </div>
  );
}
