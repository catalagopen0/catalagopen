import React, { useMemo, useState } from 'react';
import {
  Search,
  AlertTriangle,
  PackageCheck,
  PackageX,
  ArrowUpRight,
  ArrowDownRight,
  Plus,
  Minus,
  History,
  Download,
  Copy,
  MessageCircle,
  ShoppingBag,
} from 'lucide-react';
import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  exportToCsv,
  formatCurrency,
  formatDateTime,
  getEffectivePrice,
} from '../../lib/utils';
import { recordStockMovements } from '../../hooks/useRealtimeStore';
import { SmartImage } from '../SmartImage';
import type { Product, StockMovement } from '../../types/store';

interface InventoryTabProps {
  products: Product[];
  movements: StockMovement[];
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warn') => void;
}

export const InventoryTab: React.FC<InventoryTabProps> = ({
  products,
  movements,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'low' | 'out' | 'promo'>('all');
  const [subView, setSubView] = useState<'stock' | 'restock'>('stock');
  const [restockMultiplier, setRestockMultiplier] = useState<1 | 2 | 3>(2);
  const [customBuyQtys, setCustomBuyQtys] = useState<Record<string, number>>({});
  const [supplierPhone, setSupplierPhone] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adjustModal, setAdjustModal] = useState<{
    product: Product;
    qty: string;
    reason: 'reposicao' | 'ajuste_manual';
    note: string;
  } | null>(null);

  const activeProducts = useMemo(
    () => products.filter((p) => p.active !== false),
    [products]
  );

  const stats = useMemo(() => {
    let totalUnits = 0;
    let totalCostValue = 0;
    let totalRetailValue = 0;
    let lowCount = 0;
    let outCount = 0;

    activeProducts.forEach((p) => {
      const stock = p.stock ?? 0;
      const min = p.minimumStock ?? 5;
      totalUnits += stock;
      totalCostValue += ((p.costPrice || 0) + (p.otherCosts || 0)) * stock;
      totalRetailValue += getEffectivePrice(p) * stock;
      if (stock <= 0) outCount++;
      else if (stock <= min) lowCount++;
    });

    return {
      skus: activeProducts.length,
      totalUnits,
      totalCostValue,
      totalRetailValue,
      lowCount,
      outCount,
    };
  }, [activeProducts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      const stock = p.stock ?? 0;
      const min = p.minimumStock ?? 5;
      if (filter === 'low' && (stock <= 0 || stock > min)) return false;
      if (filter === 'out' && stock > 0) return false;
      if (filter === 'promo' && !p.onSale) return false;
      if (q && !(p.name || '').toLowerCase().includes(q) && !(p.category || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [activeProducts, filter, search]);

  const restockItems = useMemo(() => {
    return activeProducts
      .filter((p) => (p.stock ?? 0) <= (p.minimumStock ?? 5))
      .map((p) => {
        const stock = p.stock ?? 0;
        const min = p.minimumStock ?? 5;
        const target = Math.max(min * restockMultiplier, min + 1);
        const suggestedQty = Math.max(1, target - stock);
        const buyQty =
          customBuyQtys[p.id] !== undefined ? Math.max(0, customBuyQtys[p.id]) : suggestedQty;
        const unitCost = (p.costPrice || 0) + (p.otherCosts || 0);
        return {
          product: p,
          stock,
          min,
          suggestedQty,
          buyQty,
          unitCost,
          subtotalCost: buyQty * unitCost,
        };
      })
      .sort((a, b) => a.stock - b.stock);
  }, [activeProducts, restockMultiplier, customBuyQtys]);

  const restockTotals = useMemo(() => {
    return restockItems.reduce(
      (acc, item) => ({
        units: acc.units + item.buyQty,
        cost: acc.cost + item.subtotalCost,
      }),
      { units: 0, cost: 0 }
    );
  }, [restockItems]);

  const buildRestockText = () => {
    const lines = restockItems
      .filter((i) => i.buyQty > 0)
      .map(
        (i, idx) =>
          `${idx + 1}. ${i.product.name}${i.product.flavor ? ` (${i.product.flavor})` : ''} — Comprar: *${i.buyQty} un.* (Atual: ${i.stock})`
      );
    return `*Pedido de Reposição de Estoque*\nData: ${new Date().toLocaleDateString('pt-BR')}\n\n${lines.join('\n')}\n\n*Total:* ${restockTotals.units} unidades (Custo est.: ${formatCurrency(restockTotals.cost)})`;
  };

  const handleCopyRestockList = async () => {
    if (!restockItems.some((i) => i.buyQty > 0)) {
      onToast('Nenhum item com quantidade acima de zero para copiar.', 'warn');
      return;
    }
    try {
      await navigator.clipboard.writeText(buildRestockText());
      onToast('Lista de reposição copiada para enviar ao fornecedor!', 'success');
    } catch {
      onToast('Não foi possível copiar automaticamente.', 'error');
    }
  };

  const handleSendRestockWhatsApp = () => {
    if (!restockItems.some((i) => i.buyQty > 0)) {
      onToast('Nenhum item com quantidade acima de zero.', 'warn');
      return;
    }
    const cleanPhone = supplierPhone.replace(/\D/g, '');
    const text = encodeURIComponent(buildRestockText());
    const url =
      cleanPhone.length >= 10
        ? `https://wa.me/${cleanPhone}?text=${text}`
        : `https://wa.me/?text=${text}`;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => link.remove(), 400);
  };

  const handleExportInventoryCsv = () => {
    exportToCsv(
      `estoque-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Produto', 'Categoria', 'Sabor', 'Estoque Atual', 'Estoque Mínimo', 'Custo Un.', 'Venda Un.', 'Status'],
      activeProducts.map((p) => {
        const stock = p.stock ?? 0;
        const min = p.minimumStock ?? 5;
        const status = stock <= 0 ? 'Esgotado' : stock <= min ? 'Baixo' : 'Normal';
        return [
          p.name,
          p.category || '',
          p.flavor || '',
          stock,
          min,
          ((p.costPrice || 0) + (p.otherCosts || 0)).toFixed(2),
          getEffectivePrice(p).toFixed(2),
          status,
        ];
      })
    );
    onToast('Planilha de estoque exportada!', 'success');
  };

  const handleExportRestockCsv = () => {
    exportToCsv(
      `lista-reposicao-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Produto', 'Categoria', 'Sabor', 'Atual', 'Mínimo', 'Qtd Comprar', 'Custo Un.', 'Subtotal Custo'],
      restockItems
        .filter((i) => i.buyQty > 0)
        .map((i) => [
          i.product.name,
          i.product.category || '',
          i.product.flavor || '',
          i.stock,
          i.min,
          i.buyQty,
          i.unitCost.toFixed(2),
          i.subtotalCost.toFixed(2),
        ])
    );
    onToast('Lista de reposição exportada!', 'success');
  };

  const adjustStockAtomic = async (
    product: Product,
    delta: number,
    reason: StockMovement['reason'],
    note?: string
  ) => {
    if (delta === 0) return;
    setBusyId(product.id);
    try {
      let prevVal = 0;
      let nextVal = 0;
      await runTransaction(db, async (tx) => {
        const ref = doc(db, 'products', product.id);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Produto não encontrado.');
        prevVal = snap.data().stock ?? 0;
        nextVal = Math.max(0, prevVal + delta);
        tx.update(ref, {
          stock: nextVal,
          updatedAt: new Date().toISOString(),
        });
      });

      await recordStockMovements([
        {
          productId: product.id,
          productName: product.name,
          previousStock: prevVal,
          delta: nextVal - prevVal,
          newStock: nextVal,
          reason,
          note: note || '',
        },
      ]);
      onToast(
        `Estoque de "${product.name}": ${prevVal} → ${nextVal} un.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao atualizar estoque.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCustomAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustModal) return;
    const targetStock = Math.max(0, parseInt(adjustModal.qty, 10) || 0);
    const current = adjustModal.product.stock ?? 0;
    const delta = targetStock - current;
    if (delta === 0) {
      setAdjustModal(null);
      return;
    }
    await adjustStockAtomic(
      adjustModal.product,
      delta,
      adjustModal.reason,
      adjustModal.note || 'Ajuste direto no painel de estoque'
    );
    setAdjustModal(null);
  };

  const reasonLabels: Record<StockMovement['reason'], string> = {
    venda_online: 'Venda Online',
    venda_manual: 'Venda Manual',
    ajuste_manual: 'Ajuste Manual',
    reposicao: 'Reposição',
    estorno: 'Estorno / Devolução',
    cadastro: 'Cadastro Inicial',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-stone-900">
            Gestão de Estoque em Tempo Real
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            Sincronização instantânea entre vendas online, PDV manual e reposições de mercadoria.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSubView('stock')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                subView === 'stock'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Estoque & Movimentações
            </button>
            <button
              type="button"
              onClick={() => setSubView('restock')}
              className={`px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 ${
                subView === 'restock'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Lista de Reposição ({restockItems.length})
            </button>
          </div>
          <button
            type="button"
            onClick={handleExportInventoryCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <span className="text-xs text-stone-500 block">Unidades em Estoque</span>
          <span className="font-mono-num text-2xl font-bold text-stone-900">
            {stats.totalUnits}
          </span>
          <span className="text-[11px] text-stone-400 block mt-0.5 font-mono-num">
            {stats.skus} produtos ativos
          </span>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <span className="text-xs text-stone-500 block">Capital Investido (Custo)</span>
          <span className="font-mono-num text-xl font-bold text-stone-900">
            {formatCurrency(stats.totalCostValue)}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <span className="text-xs text-stone-500 block">Potencial de Venda</span>
          <span className="font-mono-num text-xl font-bold text-emerald-700">
            {formatCurrency(stats.totalRetailValue)}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <span className="text-xs text-stone-500 block">Estoque Baixo</span>
          <span className="font-mono-num text-2xl font-bold text-amber-600">
            {stats.lowCount}
          </span>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <span className="text-xs text-stone-500 block">Esgotados</span>
          <span className="font-mono-num text-2xl font-bold text-red-600">
            {stats.outCount}
          </span>
        </div>
      </div>

      {subView === 'restock' ? (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <p className="text-xs font-bold text-stone-900">
                  Sugestão Automática de Compra (Itens ≤ Mínimo)
                </p>
                <p className="text-[11px] text-stone-500">
                  {restockItems.length} produto(s) precisam de reposição · {restockTotals.units} un.
                  estimadas ({formatCurrency(restockTotals.cost)})
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg text-[11px] font-semibold">
                {([1, 2, 3] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setRestockMultiplier(m);
                      setCustomBuyQtys({});
                    }}
                    className={`px-2.5 py-1 rounded-md ${
                      restockMultiplier === m
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Alvo {m}x mín.
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="tel"
                placeholder="WhatsApp fornecedor (opcional)"
                value={supplierPhone}
                onChange={(e) => setSupplierPhone(e.target.value)}
                className="px-3 py-1.5 text-xs border border-stone-200 rounded-lg font-mono-num w-48"
              />
              <button
                type="button"
                onClick={handleCopyRestockList}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                <Copy className="w-3.5 h-3.5" />
                Copiar Lista
              </button>
              <button
                type="button"
                onClick={handleSendRestockWhatsApp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Enviar WhatsApp
              </button>
              <button
                type="button"
                onClick={handleExportRestockCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500 uppercase">
                  <th className="py-2.5 px-3">Produto</th>
                  <th className="py-2.5 px-3 text-center">Atual / Mín.</th>
                  <th className="py-2.5 px-3 text-center">Qtd a Comprar</th>
                  <th className="py-2.5 px-3 text-right">Custo Un.</th>
                  <th className="py-2.5 px-3 text-right">Subtotal Custo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {restockItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-emerald-700 font-medium">
                      Nenhum produto abaixo do estoque mínimo. Tudo abastecido!
                    </td>
                  </tr>
                ) : (
                  restockItems.map((item) => (
                    <tr key={item.product.id} className="hover:bg-stone-50/70">
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-stone-900">{item.product.name}</p>
                        <p className="text-[11px] text-stone-400 capitalize">
                          {[item.product.category, item.product.flavor].filter(Boolean).join(' · ') ||
                            '—'}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono-num">
                        <span
                          className={`font-bold ${
                            item.stock <= 0 ? 'text-red-600' : 'text-amber-600'
                          }`}
                        >
                          {item.stock}
                        </span>
                        <span className="text-stone-400"> / {item.min}</span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="number"
                          min="0"
                          value={item.buyQty}
                          onChange={(e) =>
                            setCustomBuyQtys((prev) => ({
                              ...prev,
                              [item.product.id]: Math.max(0, parseInt(e.target.value, 10) || 0),
                            }))
                          }
                          className="w-20 px-2 py-1 text-center font-mono-num font-bold border border-stone-200 rounded-lg"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-stone-500">
                        {formatCurrency(item.unitCost)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-stone-900">
                        {formatCurrency(item.subtotalCost)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {restockItems.length > 0 && (
                <tfoot>
                  <tr className="bg-stone-50 border-t border-stone-200 text-xs font-bold">
                    <td colSpan={2} className="py-3 px-3 text-stone-700">
                      Total Estimado do Pedido de Compra
                    </td>
                    <td className="py-3 px-3 text-center font-mono-num text-stone-900">
                      {restockTotals.units} un.
                    </td>
                    <td className="py-3 px-3" />
                    <td className="py-3 px-3 text-right font-mono-num text-sm text-stone-900">
                      {formatCurrency(restockTotals.cost)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      ) : (
        <>
          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg text-xs font-semibold">
              {[
                { id: 'all' as const, label: `Todos (${stats.skus})` },
                { id: 'low' as const, label: `Estoque Baixo (${stats.lowCount})` },
                { id: 'out' as const, label: `Esgotados (${stats.outCount})` },
                { id: 'promo' as const, label: 'Em Promoção' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                    filter === t.id
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar produto no estoque..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
              />
            </div>
          </div>

      {/* Stock Table */}
      <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500 uppercase">
              <th className="py-2.5 px-3">Produto</th>
              <th className="py-2.5 px-3">Situação</th>
              <th className="py-2.5 px-3 text-right">Custo Un.</th>
              <th className="py-2.5 px-3 text-right">Venda Un.</th>
              <th className="py-2.5 px-3 text-center">Mínimo</th>
              <th className="py-2.5 px-3 text-center">Atual</th>
              <th className="py-2.5 px-3 text-right">Ajuste Rápido</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-stone-400">
                  Nenhum produto neste filtro.
                </td>
              </tr>
            ) : (
              filtered.map((p) => {
                const stock = p.stock ?? 0;
                const min = p.minimumStock ?? 5;
                const isOut = stock <= 0;
                const isLow = !isOut && stock <= min;
                const isBusy = busyId === p.id;

                return (
                  <tr key={p.id} className="hover:bg-stone-50/70">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <SmartImage
                          src={p.imageUrl}
                          version={p.updatedAt}
                          alt={p.name}
                          className="w-9 h-9 rounded-lg border border-stone-200 shrink-0"
                          imgClassName="w-full h-full object-contain p-0.5"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-stone-900 truncate max-w-[200px]">
                            {p.name}
                          </p>
                          <p className="text-[11px] text-stone-400 capitalize">
                            {p.category || 'Sem categoria'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      {isOut ? (
                        <span className="inline-flex items-center gap-1 text-red-600 font-semibold">
                          <PackageX className="w-3.5 h-3.5" />
                          Esgotado
                        </span>
                      ) : isLow ? (
                        <span className="inline-flex items-center gap-1 text-amber-600 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Baixo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <PackageCheck className="w-3.5 h-3.5" />
                          Normal
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-stone-500">
                      {formatCurrency((p.costPrice || 0) + (p.otherCosts || 0))}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                      {formatCurrency(getEffectivePrice(p))}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono-num text-stone-500">
                      {min}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono-num font-bold text-sm text-stone-900">
                      {stock}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={isBusy || stock <= 0}
                          onClick={() => adjustStockAtomic(p, -1, 'ajuste_manual', 'Saída rápida -1')}
                          className="p-1.5 rounded border border-stone-200 hover:bg-stone-100 disabled:opacity-40"
                          title="Remover 1"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => adjustStockAtomic(p, 1, 'reposicao', 'Entrada rápida +1')}
                          className="p-1.5 rounded border border-stone-200 hover:bg-stone-100 disabled:opacity-40"
                          title="Adicionar 1"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => adjustStockAtomic(p, 10, 'reposicao', 'Reposição rápida +10')}
                          className="px-2 py-1 rounded border border-stone-200 text-[11px] font-mono-num font-semibold hover:bg-stone-100 disabled:opacity-40"
                        >
                          +10
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setAdjustModal({
                              product: p,
                              qty: String(stock),
                              reason: 'reposicao',
                              note: '',
                            })
                          }
                          className="px-2.5 py-1 rounded bg-stone-900 text-white text-[11px] font-semibold hover:bg-stone-800"
                        >
                          Ajustar
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Real-time Movements Ledger */}
      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-stone-900">
              Livro de Movimentações em Tempo Real
            </h3>
          </div>
          <span className="text-[11px] text-stone-400 font-mono-num">
            Últimos {movements.length} registros
          </span>
        </div>

        <div className="max-h-72 overflow-y-auto divide-y divide-stone-100 text-xs">
          {movements.length === 0 ? (
            <p className="py-8 text-center text-stone-400">
              Nenhuma movimentação registrada ainda. Ajustes e vendas aparecerão aqui em tempo real.
            </p>
          ) : (
            movements.map((m) => (
              <div
                key={m.id}
                className="px-4 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {m.delta >= 0 ? (
                    <ArrowUpRight className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <ArrowDownRight className="w-4 h-4 text-red-600 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-stone-900 truncate">
                      {m.productName}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      {reasonLabels[m.reason] || m.reason}
                      {m.referenceId ? ` · ${m.referenceId}` : ''}
                      {m.note ? ` · ${m.note}` : ''}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 font-mono-num">
                  <span
                    className={`font-bold block ${
                      m.delta >= 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {m.delta >= 0 ? `+${m.delta}` : m.delta} un. ({m.previousStock} → {m.newStock})
                  </span>
                  <span className="text-[10px] text-stone-400">
                    {formatDateTime(m.createdAt)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
        </>
      )}

      {/* Adjust Stock Modal */}
      {adjustModal && (
        <div
          onClick={() => setAdjustModal(null)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveCustomAdjustment}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl"
          >
            <h4 className="font-display font-bold text-base text-stone-900">
              Ajustar Estoque — {adjustModal.product.name}
            </h4>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Nova Quantidade em Estoque (Atual: {adjustModal.product.stock ?? 0})
              </label>
              <input
                type="number"
                min="0"
                required
                value={adjustModal.qty}
                onChange={(e) =>
                  setAdjustModal({ ...adjustModal, qty: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono-num font-bold border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Tipo de Movimentação
              </label>
              <select
                value={adjustModal.reason}
                onChange={(e) =>
                  setAdjustModal({
                    ...adjustModal,
                    reason: e.target.value as 'reposicao' | 'ajuste_manual',
                  })
                }
                className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg bg-white"
              >
                <option value="reposicao">Reposição de Compra</option>
                <option value="ajuste_manual">Ajuste de Inventário / Perda</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Observação (opcional)
              </label>
              <input
                type="text"
                value={adjustModal.note}
                onChange={(e) =>
                  setAdjustModal({ ...adjustModal, note: e.target.value })
                }
                placeholder="Ex: Nota fiscal #4512"
                className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustModal(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold"
              >
                Confirmar Ajuste
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
