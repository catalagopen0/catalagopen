import React, { useMemo, useState } from 'react';
import {
  Calculator,
  AlertTriangle,
  CheckCircle2,
  TrendingDown,
  Layers,
  Tag,
} from 'lucide-react';
import { doc, writeBatch, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { calculatePromoMetrics, formatCurrency } from '../../lib/utils';
import type { Product } from '../../types/store';

interface PromoCalculatorTabProps {
  products: Product[];
  categories: string[];
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warn') => void;
}

export const PromoCalculatorTab: React.FC<PromoCalculatorTabProps> = ({
  products,
  categories,
  onToast,
}) => {
  const activeProducts = useMemo(
    () => products.filter((p) => p.active !== false),
    [products]
  );

  // Single-product deep simulator
  const [selectedId, setSelectedId] = useState<string>('');
  const selectedProduct = useMemo(
    () => activeProducts.find((p) => p.id === selectedId) || activeProducts[0] || null,
    [activeProducts, selectedId]
  );

  const [simMode, setSimMode] = useState<'discount' | 'price' | 'targetProfit'>('discount');
  const [simInput, setSimInput] = useState<string>('15');
  const [applyingSingle, setApplyingSingle] = useState(false);

  const singleSim = useMemo(() => {
    if (!selectedProduct) return null;
    const cost = selectedProduct.costPrice || 0;
    const other = selectedProduct.otherCosts || 0;
    const baseCost = cost + other;
    const regularPrice = selectedProduct.price || 0;
    const val = parseFloat(simInput) || 0;

    let proposedPromo = regularPrice;
    if (simMode === 'discount') {
      proposedPromo = Math.max(0, +(regularPrice * (1 - val / 100)).toFixed(2));
    } else if (simMode === 'price') {
      proposedPromo = Math.max(0, +val.toFixed(2));
    } else {
      proposedPromo = Math.max(0, +(baseCost + val).toFixed(2));
    }

    return calculatePromoMetrics({
      costPrice: cost,
      otherCosts: other,
      price: regularPrice,
      promoPrice: proposedPromo,
      stock: selectedProduct.stock ?? 0,
    });
  }, [selectedProduct, simMode, simInput]);

  const applySinglePromo = async () => {
    if (!selectedProduct || !singleSim) return;
    setApplyingSingle(true);
    try {
      await updateDoc(doc(db, 'products', selectedProduct.id), {
        onSale: true,
        promoPrice: singleSim.promoPrice,
        discountPct: Math.max(0, singleSim.discountPct),
        updatedAt: new Date().toISOString(),
      });
      onToast(
        `Promoção aplicada em "${selectedProduct.name}" (${formatCurrency(singleSim.promoPrice)}).`,
        'success'
      );
    } catch {
      onToast('Erro ao aplicar promoção.', 'error');
    } finally {
      setApplyingSingle(false);
    }
  };

  const removeSinglePromo = async () => {
    if (!selectedProduct) return;
    setApplyingSingle(true);
    try {
      await updateDoc(doc(db, 'products', selectedProduct.id), {
        onSale: false,
        promoPrice: null,
        discountPct: 0,
        updatedAt: new Date().toISOString(),
      });
      onToast(`Promoção encerrada para "${selectedProduct.name}".`, 'info');
    } catch {
      onToast('Erro ao remover promoção.', 'error');
    } finally {
      setApplyingSingle(false);
    }
  };

  // Batch Campaign Simulator
  const [batchCategory, setBatchCategory] = useState<string>('all');
  const [batchDiscount, setBatchDiscount] = useState<string>('15');
  const [excludedIds, setExcludedIds] = useState<Record<string, boolean>>({});
  const [applyingBatch, setApplyingBatch] = useState(false);

  const batchPreview = useMemo(() => {
    const pct = Math.min(95, Math.max(0, parseFloat(batchDiscount) || 0));
    const filtered = activeProducts.filter((p) =>
      batchCategory === 'all'
        ? true
        : (p.category || '').toLowerCase() === batchCategory.toLowerCase()
    );

    return filtered.map((p) => {
      const proposed = Math.max(0, +((p.price || 0) * (1 - pct / 100)).toFixed(2));
      const metrics = calculatePromoMetrics({
        costPrice: p.costPrice || 0,
        otherCosts: p.otherCosts || 0,
        price: p.price || 0,
        promoPrice: proposed,
        stock: p.stock ?? 0,
      });
      const included = !excludedIds[p.id];
      return { product: p, metrics, included };
    });
  }, [activeProducts, batchCategory, batchDiscount, excludedIds]);

  const batchSummary = useMemo(() => {
    const activeRows = batchPreview.filter((r) => r.included);
    const totalNormalStockProfit = activeRows.reduce(
      (a, r) => a + r.metrics.stockNormalProfit,
      0
    );
    const totalPromoStockProfit = activeRows.reduce(
      (a, r) => a + r.metrics.stockPromoProfit,
      0
    );
    const lossCount = activeRows.filter((r) => r.metrics.status === 'loss').length;
    return {
      count: activeRows.length,
      totalNormalStockProfit,
      totalPromoStockProfit,
      profitDelta: totalPromoStockProfit - totalNormalStockProfit,
      lossCount,
    };
  }, [batchPreview]);

  const applyBatchPromo = async () => {
    const targets = batchPreview.filter((r) => r.included);
    if (!targets.length) {
      onToast('Nenhum produto selecionado para aplicar.', 'warn');
      return;
    }
    if (
      batchSummary.lossCount > 0 &&
      !window.confirm(
        `${batchSummary.lossCount} produto(s) ficarão com lucro negativo (prejuízo). Deseja aplicar mesmo assim?`
      )
    ) {
      return;
    }

    setApplyingBatch(true);
    try {
      const batch = writeBatch(db);
      const now = new Date().toISOString();
      const pct = Math.min(95, Math.max(0, parseFloat(batchDiscount) || 0));
      targets.forEach(({ product, metrics }) => {
        batch.update(doc(db, 'products', product.id), {
          onSale: true,
          discountPct: pct,
          promoPrice: metrics.promoPrice,
          updatedAt: now,
        });
      });
      await batch.commit();
      onToast(`Campanha aplicada em ${targets.length} produto(s)!`, 'success');
    } catch {
      onToast('Erro ao aplicar campanha em lote.', 'error');
    } finally {
      setApplyingBatch(false);
    }
  };

  const clearBatchPromo = async () => {
    const targets = batchPreview.filter((r) => r.included && r.product.onSale);
    if (!targets.length) {
      onToast('Nenhum produto selecionado está em promoção.', 'info');
      return;
    }
    setApplyingBatch(true);
    try {
      const batch = writeBatch(db);
      const now = new Date().toISOString();
      targets.forEach(({ product }) => {
        batch.update(doc(db, 'products', product.id), {
          onSale: false,
          discountPct: 0,
          promoPrice: null,
          updatedAt: now,
        });
      });
      await batch.commit();
      onToast(`Promoções encerradas em ${targets.length} produto(s).`, 'info');
    } catch {
      onToast('Erro ao encerrar promoções.', 'error');
    } finally {
      setApplyingBatch(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-2xl font-bold text-stone-900">
          Calculadora de Promoções e Lucratividade
        </h2>
        <p className="text-xs text-stone-500 mt-1">
          Simule descontos, margem líquida e ponto de equilíbrio antes de atualizar o preço na loja.
        </p>
      </div>

      {/* Section 1: Single Product Simulator */}
      <section className="bg-white rounded-xl border border-stone-200 p-5 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3 pb-3 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-stone-900">
              Simulador Unitário por Produto
            </h3>
          </div>
          {selectedProduct?.onSale && (
            <span className="text-xs font-semibold text-red-600 font-mono-num">
              Em promoção ativa: {formatCurrency(selectedProduct.promoPrice || 0)} (-
              {selectedProduct.discountPct}%)
            </span>
          )}
        </div>

        {!selectedProduct ? (
          <p className="text-xs text-stone-500">Cadastre produtos para simular promoções.</p>
        ) : (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Produto para Simulação
                </label>
                <select
                  value={selectedProduct.id}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg bg-white"
                >
                  {activeProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatCurrency(p.price)} (Est: {p.stock ?? 0})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-stone-600">
                  Simular a partir de:
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 rounded-lg text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setSimMode('discount');
                      setSimInput('15');
                    }}
                    className={`py-1.5 rounded-md transition-colors ${
                      simMode === 'discount'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-500'
                    }`}
                  >
                    Desconto %
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSimMode('price');
                      setSimInput(String(selectedProduct.price || 0));
                    }}
                    className={`py-1.5 rounded-md transition-colors ${
                      simMode === 'price'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-500'
                    }`}
                  >
                    Preço Final R$
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSimMode('targetProfit');
                      setSimInput('10');
                    }}
                    className={`py-1.5 rounded-md transition-colors ${
                      simMode === 'targetProfit'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-500'
                    }`}
                  >
                    Lucro Alvo R$
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  {simMode === 'discount'
                    ? 'Percentual de Desconto (%)'
                    : simMode === 'price'
                    ? 'Preço Promocional Desejado (R$)'
                    : 'Lucro Líquido Desejado por Unidade (R$)'}
                </label>
                <input
                  type="number"
                  step={simMode === 'discount' ? '1' : '0.01'}
                  min="0"
                  value={simInput}
                  onChange={(e) => setSimInput(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono-num font-bold border border-stone-200 rounded-lg"
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={applyingSingle}
                  onClick={applySinglePromo}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50"
                >
                  {applyingSingle ? 'Aplicando...' : 'Aplicar Promoção no Produto'}
                </button>
                {selectedProduct.onSale && (
                  <button
                    type="button"
                    disabled={applyingSingle}
                    onClick={removeSinglePromo}
                    className="py-2.5 px-3 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    Encerrar
                  </button>
                )}
              </div>
            </div>

            {singleSim && (
              <div className="lg:col-span-7 space-y-4">
                {/* Status Banner */}
                <div
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                    singleSim.status === 'loss'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : singleSim.status === 'low_margin' || singleSim.status === 'breakeven'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {singleSim.status === 'loss' ? (
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {singleSim.status === 'loss'
                        ? `PREJUÍZO de ${formatCurrency(Math.abs(singleSim.promoProfit))} por unidade vendida!`
                        : singleSim.status === 'breakeven'
                        ? 'Ponto de equilíbrio: você cobre os custos sem lucro.'
                        : singleSim.status === 'low_margin'
                        ? 'Atenção: margem promocional abaixo de 15%.'
                        : 'Promoção financeiramente saudável.'}
                    </span>
                  </div>
                  <span className="font-mono-num font-bold whitespace-nowrap">
                    Máx. s/ prejuízo: {singleSim.breakEvenDiscountPct}%
                  </span>
                </div>

                {/* Comparison Grid: Before vs Promo */}
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-4 rounded-xl border border-stone-200 bg-stone-50 space-y-2">
                    <p className="font-semibold text-stone-500 uppercase tracking-wider text-[11px]">
                      Preço Normal Atual
                    </p>
                    <p className="text-xl font-bold font-mono-num text-stone-900">
                      {formatCurrency(selectedProduct.price)}
                    </p>
                    <div className="space-y-1 pt-2 border-t border-stone-200 font-mono-num">
                      <div className="flex justify-between">
                        <span className="text-stone-500">Custo unitário:</span>
                        <span>{formatCurrency(singleSim.totalUnitCost)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">Lucro / un.:</span>
                        <span className="font-semibold text-emerald-700">
                          {formatCurrency(singleSim.normalProfit)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">Margem:</span>
                        <span>{singleSim.normalMarginPct}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">
                          Lucro total estoque ({selectedProduct.stock ?? 0}un):
                        </span>
                        <span className="font-semibold">
                          {formatCurrency(singleSim.stockNormalProfit)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-stone-900 bg-white space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-amber-700 uppercase tracking-wider text-[11px]">
                        Simulação Promocional
                      </p>
                      <span className="font-mono-num font-bold text-red-600">
                        -{singleSim.discountPct}%
                      </span>
                    </div>
                    <p className="text-xl font-bold font-mono-num text-red-600">
                      {formatCurrency(singleSim.promoPrice)}
                    </p>
                    <div className="space-y-1 pt-2 border-t border-stone-100 font-mono-num">
                      <div className="flex justify-between">
                        <span className="text-stone-500">Redução lucro/un.:</span>
                        <span className="text-amber-700">
                          {formatCurrency(singleSim.profitDelta)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">Lucro promo / un.:</span>
                        <span
                          className={`font-bold ${
                            singleSim.promoProfit < 0 ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {formatCurrency(singleSim.promoProfit)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">Margem promo:</span>
                        <span className="font-bold">{singleSim.promoMarginPct}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">
                          Lucro estoque ({selectedProduct.stock ?? 0}un):
                        </span>
                        <span className="font-bold">
                          {formatCurrency(singleSim.stockPromoProfit)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 2: Batch Campaign Simulator */}
      <section className="bg-white rounded-xl border border-stone-200 p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-stone-900">
              Simulador de Campanha Sazonal em Lote
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={batchCategory}
              onChange={(e) => setBatchCategory(e.target.value)}
              className="px-3 py-2 text-xs border border-stone-200 rounded-lg bg-white capitalize"
            >
              <option value="all">Todas as categorias</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 px-3 py-1.5 border border-stone-200 rounded-lg bg-stone-50">
              <Tag className="w-3.5 h-3.5 text-stone-500" />
              <span className="text-xs text-stone-600">Desconto:</span>
              <input
                type="number"
                min="0"
                max="95"
                value={batchDiscount}
                onChange={(e) => setBatchDiscount(e.target.value)}
                className="w-14 px-1.5 py-0.5 text-xs font-mono-num font-bold bg-white border border-stone-200 rounded text-center"
              />
              <span className="text-xs font-mono-num font-bold">%</span>
            </div>

            <button
              type="button"
              disabled={applyingBatch}
              onClick={applyBatchPromo}
              className="px-3.5 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50"
            >
              Aplicar ({batchSummary.count})
            </button>
            <button
              type="button"
              disabled={applyingBatch}
              onClick={clearBatchPromo}
              className="px-3 py-2 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              Encerrar Promoções
            </button>
          </div>
        </div>

        {/* Batch KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-stone-50 border border-stone-200">
            <span className="text-stone-500 block">Lucro Normal do Estoque</span>
            <span className="font-mono-num font-bold text-sm text-stone-900">
              {formatCurrency(batchSummary.totalNormalStockProfit)}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-stone-50 border border-stone-200">
            <span className="text-stone-500 block">Lucro Previsto na Promoção</span>
            <span className="font-mono-num font-bold text-sm text-emerald-700">
              {formatCurrency(batchSummary.totalPromoStockProfit)}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-stone-50 border border-stone-200">
            <span className="text-stone-500 block">Impacto no Lucro Total</span>
            <span className="font-mono-num font-bold text-sm text-amber-700 inline-flex items-center gap-1">
              <TrendingDown className="w-3.5 h-3.5" />
              {formatCurrency(batchSummary.profitDelta)}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-stone-50 border border-stone-200">
            <span className="text-stone-500 block">Itens em Risco (Prejuízo)</span>
            <span
              className={`font-mono-num font-bold text-sm ${
                batchSummary.lossCount > 0 ? 'text-red-600' : 'text-emerald-700'
              }`}
            >
              {batchSummary.lossCount} produto(s)
            </span>
          </div>
        </div>

        <div className="overflow-x-auto border border-stone-200 rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500 uppercase">
                <th className="py-2.5 px-3 w-8">Inc.</th>
                <th className="py-2.5 px-3">Produto</th>
                <th className="py-2.5 px-3 text-right">Custo</th>
                <th className="py-2.5 px-3 text-right">Normal</th>
                <th className="py-2.5 px-3 text-right">Promo (-{batchDiscount}%)</th>
                <th className="py-2.5 px-3 text-right">Lucro Promo</th>
                <th className="py-2.5 px-3 text-right">Margem</th>
                <th className="py-2.5 px-3">Diagnóstico</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-xs">
              {batchPreview.map(({ product, metrics, included }) => (
                <tr key={product.id} className={!included ? 'opacity-45 bg-stone-50' : ''}>
                  <td className="py-2 px-3">
                    <input
                      type="checkbox"
                      checked={included}
                      onChange={() =>
                        setExcludedIds((prev) => ({
                          ...prev,
                          [product.id]: !prev[product.id],
                        }))
                      }
                      className="accent-stone-900"
                    />
                  </td>
                  <td className="py-2 px-3 font-medium text-stone-900 max-w-[200px] truncate">
                    {product.name}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num text-stone-500">
                    {formatCurrency(metrics.totalUnitCost)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num">
                    {formatCurrency(product.price)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num font-bold text-red-600">
                    {formatCurrency(metrics.promoPrice)}
                  </td>
                  <td
                    className={`py-2 px-3 text-right font-mono-num font-bold ${
                      metrics.promoProfit < 0 ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    {formatCurrency(metrics.promoProfit)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono-num">
                    {metrics.promoMarginPct}%
                  </td>
                  <td className="py-2 px-3">
                    <span
                      className={`font-semibold ${
                        metrics.status === 'loss'
                          ? 'text-red-600'
                          : metrics.status === 'low_margin' || metrics.status === 'breakeven'
                          ? 'text-amber-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {metrics.status === 'loss'
                        ? 'Prejuízo'
                        : metrics.status === 'breakeven'
                        ? 'Zero Lucro'
                        : metrics.status === 'low_margin'
                        ? 'Margem Baixa'
                        : 'Saudável'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
