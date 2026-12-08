import React, { useMemo, useState } from 'react';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  Plus,
  Trash2,
  Download,
  CreditCard,
  QrCode,
  Banknote,
  Handshake,
} from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  exportToCsv,
  formatCurrency,
  formatDate,
  parseDateSafe,
} from '../../lib/utils';
import type {
  ExpenseCategory,
  ExpenseRecord,
  Order,
  PaymentRecord,
} from '../../types/store';

interface FinanceTabProps {
  orders: Order[];
  paymentHistory: PaymentRecord[];
  expenses: ExpenseRecord[];
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warn') => void;
}

const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
  estoque: 'Compra de Estoque',
  frete: 'Frete / Motoboy',
  embalagem: 'Embalagens',
  taxas: 'Taxas / Maquininha',
  fixas: 'Aluguel / Contas Fixas',
  retirada: 'Retirada / Pró-labore',
  outros: 'Outras Despesas',
};

export const FinanceTab: React.FC<FinanceTabProps> = ({
  orders,
  paymentHistory,
  expenses,
  onToast,
}) => {
  const [periodPreset, setPeriodPreset] = useState<'today' | '7d' | 'month' | 'all'>('month');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // New expense form
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('frete');
  const [amount, setAmount] = useState('');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expNote, setExpNote] = useState('');
  const [saving, setSaving] = useState(false);

  const inRange = (dateVal: unknown): boolean => {
    const d = parseDateSafe(dateVal);
    if (!d) return periodPreset === 'all' && !fromDate && !toDate;
    const dayStr = d.toISOString().slice(0, 10);
    if (fromDate && dayStr < fromDate) return false;
    if (toDate && dayStr > toDate) return false;

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    if (periodPreset === 'today') return dayStr === todayStr;
    if (periodPreset === '7d') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      start.setHours(0, 0, 0, 0);
      return d >= start;
    }
    if (periodPreset === 'month') {
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }
    return true;
  };

  const summary = useMemo(() => {
    let grossRevenue = 0;
    let totalCostOfGoods = 0;
    let concludedCount = 0;

    const byPayment: Record<string, { label: string; total: number; count: number }> = {
      pix: { label: 'PIX', total: 0, count: 0 },
      cartao: { label: 'Cartão', total: 0, count: 0 },
      dinheiro: { label: 'Dinheiro', total: 0, count: 0 },
      avista: { label: 'À Vista (PDV)', total: 0, count: 0 },
      fiado_quitado: { label: 'Fiado / Parcelado (Quitado)', total: 0, count: 0 },
    };

    orders.forEach((o) => {
      if (
        (o.status === 'Concluído' || o.status === 'Entregue' || o.status === 'Pago') &&
        inRange(o.createdAt)
      ) {
        const val = Number(o.finalizedValue ?? o.subtotal) || 0;
        let cost = 0;
        (o.products || []).forEach((p) => {
          cost += (Number(p.costPrice) || 0) * (Number(p.quantity) || 0);
        });
        grossRevenue += val;
        totalCostOfGoods += cost;
        concludedCount++;

        const pt =
          o.paymentType === 'fiado' || o.paymentType === 'parcelado'
            ? 'fiado_quitado'
            : o.paymentType || 'avista';
        if (!byPayment[pt]) {
          byPayment[pt] = { label: pt.toUpperCase(), total: 0, count: 0 };
        }
        byPayment[pt].total += val;
        byPayment[pt].count++;
      }
    });

    const filteredExpenses = expenses
      .filter((e) => inRange(e.date || e.createdAt))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const totalExpenses = filteredExpenses.reduce(
      (a, e) => a + (Number(e.amount) || 0),
      0
    );

    const fiadoReceived = paymentHistory
      .filter((p) => inRange(p.createdAt))
      .reduce((a, p) => a + (Number(p.amount) || 0), 0);

    const grossProfit = grossRevenue - totalCostOfGoods;
    const netProfit = grossProfit - totalExpenses;
    const netMarginPct = grossRevenue > 0 ? (netProfit / grossRevenue) * 100 : 0;

    return {
      grossRevenue,
      totalCostOfGoods,
      grossProfit,
      totalExpenses,
      netProfit,
      netMarginPct,
      concludedCount,
      fiadoReceived,
      byPayment: Object.values(byPayment).filter((x) => x.count > 0 || x.total > 0),
      filteredExpenses,
    };
  }, [orders, expenses, paymentHistory, periodPreset, fromDate, toDate]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const numVal = parseFloat(amount) || 0;
    if (!desc.trim() || numVal <= 0) {
      onToast('Informe descrição e valor válido.', 'error');
      return;
    }
    setSaving(true);
    try {
      const nextItem: ExpenseRecord = {
        id: `EXP-${Date.now()}`,
        description: desc.trim(),
        category,
        amount: +numVal.toFixed(2),
        date: expDate || new Date().toISOString().slice(0, 10),
        note: expNote.trim(),
        createdAt: new Date().toISOString(),
      };
      const nextList = [nextItem, ...expenses];
      await setDoc(doc(db, 'settings', 'expenses'), {
        items: nextList,
        updatedAt: new Date().toISOString(),
      });
      setDesc('');
      setAmount('');
      setExpNote('');
      onToast('Despesa registrada no fluxo de caixa!', 'success');
    } catch {
      onToast('Erro ao registrar despesa.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (!window.confirm('Remover esta despesa do fluxo de caixa?')) return;
    try {
      await setDoc(doc(db, 'settings', 'expenses'), {
        items: expenses.filter((x) => x.id !== id),
        updatedAt: new Date().toISOString(),
      });
      onToast('Despesa removida.', 'info');
    } catch {
      onToast('Erro ao remover despesa.', 'error');
    }
  };

  const handleExportCashflowCsv = () => {
    const rows: Array<Array<string | number>> = [
      ['RESUMO FINANCEIRO', '', '', ''],
      ['Faturamento Bruto', '', '', summary.grossRevenue.toFixed(2)],
      ['Custo das Mercadorias (CMV)', '', '', summary.totalCostOfGoods.toFixed(2)],
      ['Lucro Bruto', '', '', summary.grossProfit.toFixed(2)],
      ['Despesas Operacionais', '', '', summary.totalExpenses.toFixed(2)],
      ['Lucro Líquido Real', '', '', summary.netProfit.toFixed(2)],
      ['Recebimentos de Fiado no Período', '', '', summary.fiadoReceived.toFixed(2)],
      ['', '', '', ''],
      ['DESPESAS LANÇADAS', 'Categoria', 'Observação', 'Valor (R$)'],
      ...summary.filteredExpenses.map((ex) => [
        formatDate(ex.date),
        `${ex.description} (${EXPENSE_LABELS[ex.category] || ex.category})`,
        ex.note || '-',
        ex.amount.toFixed(2),
      ]),
    ];
    exportToCsv(
      `fluxo-caixa-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Data / Indicador', 'Descrição / Categoria', 'Observação', 'Valor (R$)'],
      rows
    );
    onToast('Planilha de Fluxo de Caixa exportada!', 'success');
  };

  const payIcons: Record<string, React.ReactNode> = {
    PIX: <QrCode className="w-4 h-4 text-emerald-600" />,
    Cartão: <CreditCard className="w-4 h-4 text-sky-600" />,
    Dinheiro: <Banknote className="w-4 h-4 text-amber-600" />,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-stone-900">
            Financeiro & Fluxo de Caixa
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            Controle despesas operacionais, entradas por forma de pagamento e lucro líquido real.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCashflowCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
        >
          <Download className="w-3.5 h-3.5" />
          Exportar Fluxo (Excel)
        </button>
      </div>

      {/* Period Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg text-xs font-semibold">
          {[
            { id: 'today' as const, label: 'Hoje' },
            { id: '7d' as const, label: 'Últimos 7 dias' },
            { id: 'month' as const, label: 'Este Mês' },
            { id: 'all' as const, label: 'Todo Histórico' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setPeriodPreset(p.id);
                setFromDate('');
                setToDate('');
              }}
              className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                periodPreset === p.id && !fromDate && !toDate
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPeriodPreset('all');
            }}
            className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg font-mono-num"
          />
          <span className="text-stone-400">até</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPeriodPreset('all');
            }}
            className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg font-mono-num"
          />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <span className="text-xs text-stone-500 block">Faturamento Bruto</span>
          <span className="font-mono-num text-xl font-bold text-stone-900">
            {formatCurrency(summary.grossRevenue)}
          </span>
          <span className="text-[11px] text-stone-400 font-mono-num">
            {summary.concludedCount} venda(s)
          </span>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <span className="text-xs text-stone-500 block">Lucro Bruto (s/ CMV)</span>
          <span className="font-mono-num text-xl font-bold text-stone-900">
            {formatCurrency(summary.grossProfit)}
          </span>
          <span className="text-[11px] text-stone-400 font-mono-num">
            Custo mercadoria: {formatCurrency(summary.totalCostOfGoods)}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <span className="text-xs text-stone-500 block">Despesas / Saídas</span>
          <span className="font-mono-num text-xl font-bold text-red-600 inline-flex items-center gap-1">
            <TrendingDown className="w-4 h-4" />
            {formatCurrency(summary.totalExpenses)}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-stone-900 p-4">
          <span className="text-xs text-stone-500 block">Lucro Líquido Real</span>
          <span
            className={`font-mono-num text-xl font-bold inline-flex items-center gap-1 ${
              summary.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            {formatCurrency(summary.netProfit)}
          </span>
          <span className="text-[11px] text-stone-500 font-mono-num block">
            Margem líquida: {summary.netMarginPct.toFixed(1)}%
          </span>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <span className="text-xs text-stone-500 block">Fiado Recebido</span>
          <span className="font-mono-num text-xl font-bold text-sky-700 inline-flex items-center gap-1">
            <Handshake className="w-4 h-4" />
            {formatCurrency(summary.fiadoReceived)}
          </span>
        </div>
      </div>

      {/* Payment Breakdown + Add Expense */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 space-y-5">
          {/* Payment Methods Breakdown */}
          <div className="bg-white rounded-xl border border-stone-200 p-4 space-y-3">
            <h3 className="text-sm font-bold text-stone-900 inline-flex items-center gap-2">
              <Wallet className="w-4 h-4 text-amber-600" />
              Entradas por Forma de Pagamento
            </h3>
            {summary.byPayment.length === 0 ? (
              <p className="text-xs text-stone-400 py-4 text-center">
                Nenhuma venda concluída no período selecionado.
              </p>
            ) : (
              <div className="divide-y divide-stone-100 text-xs">
                {summary.byPayment.map((item) => {
                  const pct =
                    summary.grossRevenue > 0
                      ? Math.round((item.total / summary.grossRevenue) * 100)
                      : 0;
                  return (
                    <div key={item.label} className="py-2.5 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 font-semibold text-stone-800">
                          {payIcons[item.label] || <Wallet className="w-4 h-4 text-stone-400" />}
                          {item.label}
                          <span className="text-stone-400 font-normal font-mono-num">
                            ({item.count}x)
                          </span>
                        </span>
                        <span className="font-mono-num font-bold text-stone-900">
                          {formatCurrency(item.total)} · {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-stone-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-stone-900 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add Expense Form */}
          <form
            onSubmit={handleAddExpense}
            className="bg-white rounded-xl border border-stone-200 p-4 space-y-3"
          >
            <h3 className="text-sm font-bold text-stone-900 inline-flex items-center gap-2">
              <Plus className="w-4 h-4 text-red-600" />
              Lançar Despesa / Saída
            </h3>
            <input
              type="text"
              required
              placeholder="Descrição (ex: Motoboy entregas, Caixas, Compra Pods)"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="px-3 py-2 text-xs border border-stone-200 rounded-lg bg-white"
              >
                {(Object.keys(EXPENSE_LABELS) as ExpenseCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {EXPENSE_LABELS[k]}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="Valor (R$)"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="px-3 py-2 text-xs font-mono-num font-bold border border-stone-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="px-3 py-2 text-xs font-mono-num border border-stone-200 rounded-lg"
              />
              <input
                type="text"
                placeholder="Observação (opcional)"
                value={expNote}
                onChange={(e) => setExpNote(e.target.value)}
                className="px-3 py-2 text-xs border border-stone-200 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50"
            >
              {saving ? 'Salvando...' : 'Registrar Saída no Caixa'}
            </button>
          </form>
        </div>

        {/* Expenses List */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-stone-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-900">Despesas do Período</h3>
            <span className="text-xs font-mono-num text-stone-500">
              {summary.filteredExpenses.length} lançamento(s)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500 uppercase">
                  <th className="py-2.5 px-3">Data</th>
                  <th className="py-2.5 px-3">Descrição</th>
                  <th className="py-2.5 px-3">Categoria</th>
                  <th className="py-2.5 px-3 text-right">Valor</th>
                  <th className="py-2.5 px-3 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {summary.filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-stone-400">
                      Nenhuma despesa lançada neste período.
                    </td>
                  </tr>
                ) : (
                  summary.filteredExpenses.map((ex) => (
                    <tr key={ex.id} className="hover:bg-stone-50/70">
                      <td className="py-2.5 px-3 font-mono-num text-stone-500">
                        {formatDate(ex.date)}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-stone-900">{ex.description}</p>
                        {ex.note && (
                          <p className="text-[11px] text-stone-400">{ex.note}</p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-stone-600">
                        {EXPENSE_LABELS[ex.category] || ex.category}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-red-600">
                        -{formatCurrency(ex.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(ex.id)}
                          className="p-1 text-stone-400 hover:text-red-600"
                          title="Excluir despesa"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
