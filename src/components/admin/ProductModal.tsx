import React, { useEffect, useState } from 'react';
import { X, AlertTriangle, TrendingUp, Flame } from 'lucide-react';
import { doc, addDoc, updateDoc, collection } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { calculatePromoMetrics, formatCurrency } from '../../lib/utils';
import { ImageUploaderField } from '../ImageUploaderField';
import { recordStockMovements } from '../../hooks/useRealtimeStore';
import type { Product } from '../../types/store';

interface ProductModalProps {
  isOpen: boolean;
  product: Product | null;
  categories: string[];
  onClose: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warn') => void;
}

export const ProductModal: React.FC<ProductModalProps> = ({
  isOpen,
  product,
  categories,
  onClose,
  onToast,
}) => {
  const [name, setName] = useState('');
  const [costPrice, setCostPrice] = useState('0');
  const [otherCosts, setOtherCosts] = useState('0');
  const [profitMargin, setProfitMargin] = useState('0');
  const [price, setPrice] = useState('0');
  const [stock, setStock] = useState('0');
  const [minimumStock, setMinimumStock] = useState('5');
  const [category, setCategory] = useState('');
  const [flavor, setFlavor] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [onSale, setOnSale] = useState(false);
  const [discountPct, setDiscountPct] = useState('0');
  const [promoPrice, setPromoPrice] = useState('0');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (product) {
      setName(product.name || '');
      const c = product.costPrice || 0;
      const o = product.otherCosts || 0;
      const p = product.price || 0;
      const base = c + o;
      setCostPrice(c.toFixed(2));
      setOtherCosts(o.toFixed(2));
      setPrice(p.toFixed(2));
      setProfitMargin(base > 0 ? (((p - base) / base) * 100).toFixed(2) : '0');
      setStock(String(product.stock ?? 0));
      setMinimumStock(String(product.minimumStock ?? 5));
      setCategory(product.category || '');
      setFlavor(product.flavor || '');
      setDescription(product.description || '');
      setImageUrl(product.imageUrl || '');
      setOnSale(Boolean(product.onSale));
      setDiscountPct(String(product.discountPct || 0));
      setPromoPrice((product.promoPrice ?? p).toFixed(2));
    } else {
      setName('');
      setCostPrice('0');
      setOtherCosts('0');
      setProfitMargin('0');
      setPrice('0');
      setStock('0');
      setMinimumStock('5');
      setCategory('');
      setFlavor('');
      setDescription('');
      setImageUrl('');
      setOnSale(false);
      setDiscountPct('0');
      setPromoPrice('0');
    }
  }, [isOpen, product]);

  if (!isOpen) return null;

  const numCost = parseFloat(costPrice) || 0;
  const numOther = parseFloat(otherCosts) || 0;
  const numPrice = parseFloat(price) || 0;
  const numPromo = parseFloat(promoPrice) || 0;
  const numStock = parseInt(stock, 10) || 0;
  const baseCost = numCost + numOther;
  const normalProfit = numPrice - baseCost;

  const promoMetrics = calculatePromoMetrics({
    costPrice: numCost,
    otherCosts: numOther,
    price: numPrice,
    promoPrice: onSale ? numPromo : numPrice,
    stock: numStock,
  });

  const handleCostOrMarginChange = (
    nextCost: string,
    nextOther: string,
    nextMargin: string
  ) => {
    setCostPrice(nextCost);
    setOtherCosts(nextOther);
    setProfitMargin(nextMargin);
    const b = (parseFloat(nextCost) || 0) + (parseFloat(nextOther) || 0);
    const m = parseFloat(nextMargin) || 0;
    const sell = +(b * (1 + m / 100)).toFixed(2);
    setPrice(sell.toFixed(2));
    if (onSale) {
      const pct = parseFloat(discountPct) || 0;
      setPromoPrice((sell * (1 - pct / 100)).toFixed(2));
    }
  };

  const handleSellPriceChange = (val: string) => {
    setPrice(val);
    const p = parseFloat(val) || 0;
    if (baseCost > 0 && p > 0) {
      setProfitMargin((((p - baseCost) / baseCost) * 100).toFixed(2));
    }
    if (onSale) {
      const pct = parseFloat(discountPct) || 0;
      setPromoPrice((p * (1 - pct / 100)).toFixed(2));
    }
  };

  const handleDiscountPctChange = (val: string) => {
    setDiscountPct(val);
    const pct = parseFloat(val) || 0;
    const nextPromo = Math.max(0, +(numPrice * (1 - pct / 100)).toFixed(2));
    setPromoPrice(nextPromo.toFixed(2));
  };

  const handlePromoPriceChange = (val: string) => {
    setPromoPrice(val);
    const pp = parseFloat(val) || 0;
    if (numPrice > 0) {
      const pct = Math.max(0, +(((numPrice - pp) / numPrice) * 100).toFixed(1));
      setDiscountPct(String(pct));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onToast('Informe o nome do produto.', 'error');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const payload = {
        name: name.trim(),
        costPrice: +numCost.toFixed(2),
        otherCosts: +numOther.toFixed(2),
        profitMargin: +(parseFloat(profitMargin) || 0).toFixed(2),
        price: +numPrice.toFixed(2),
        stock: Math.max(0, numStock),
        minimumStock: Math.max(0, parseInt(minimumStock, 10) || 5),
        category,
        flavor: flavor.trim(),
        description: description.trim(),
        imageUrl: imageUrl.trim(),
        onSale,
        discountPct: onSale ? +(parseFloat(discountPct) || 0).toFixed(1) : 0,
        promoPrice: onSale ? +numPromo.toFixed(2) : null,
        active: true,
        updatedAt: now,
      };

      if (product) {
        const oldStock = product.stock ?? 0;
        await updateDoc(doc(db, 'products', product.id), payload);
        if (oldStock !== payload.stock) {
          await recordStockMovements([
            {
              productId: product.id,
              productName: payload.name,
              previousStock: oldStock,
              delta: payload.stock - oldStock,
              newStock: payload.stock,
              reason: 'ajuste_manual',
              note: 'Edição no cadastro do produto',
            },
          ]);
        }
        onToast('Produto atualizado com sucesso!', 'success');
      } else {
        const ref = await addDoc(collection(db, 'products'), {
          ...payload,
          visible: true,
          createdAt: now,
        });
        if (payload.stock > 0) {
          await recordStockMovements([
            {
              productId: ref.id,
              productName: payload.name,
              previousStock: 0,
              delta: payload.stock,
              newStock: payload.stock,
              reason: 'cadastro',
              note: 'Estoque inicial do produto',
            },
          ]);
        }
        onToast('Produto cadastrado com sucesso!', 'success');
      }
      onClose();
    } catch {
      onToast('Erro ao salvar produto.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl border border-stone-200"
      >
        <div className="sticky top-0 z-10 bg-white border-b border-stone-200 px-5 py-4 flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-stone-900">
            {product ? 'Editar Produto' : 'Novo Produto'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Nome do Produto *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Pod Ignite V80 — Menthol"
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Preço de Custo (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={costPrice}
                onChange={(e) =>
                  handleCostOrMarginChange(e.target.value, otherCosts, profitMargin)
                }
                className="w-full px-3 py-2 text-sm font-mono-num border border-stone-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Outros Custos / Frete (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={otherCosts}
                onChange={(e) =>
                  handleCostOrMarginChange(costPrice, e.target.value, profitMargin)
                }
                className="w-full px-3 py-2 text-sm font-mono-num border border-stone-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Markup sobre Custo (%)
              </label>
              <input
                type="number"
                step="0.01"
                value={profitMargin}
                onChange={(e) =>
                  handleCostOrMarginChange(costPrice, otherCosts, e.target.value)
                }
                className="w-full px-3 py-2 text-sm font-mono-num border border-stone-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Preço de Venda Normal (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => handleSellPriceChange(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num font-bold border border-stone-200 rounded-lg"
              />
              <p className="text-[11px] mt-1 font-mono-num text-emerald-700 font-medium">
                Lucro normal: {formatCurrency(normalProfit)} / un. ({promoMetrics.normalMarginPct}% margem)
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Estoque Atual
              </label>
              <input
                type="number"
                min="0"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num border border-stone-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Estoque Mínimo (Alerta)
              </label>
              <input
                type="number"
                min="0"
                value={minimumStock}
                onChange={(e) => setMinimumStock(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num border border-stone-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white capitalize"
              >
                <option value="">Sem categoria</option>
                {[...categories]
                  .sort((a, b) => a.localeCompare(b))
                  .map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Marca / Sabor
              </label>
              <input
                type="text"
                value={flavor}
                onChange={(e) => setFlavor(e.target.value)}
                placeholder="Ex: Ice Mint, Grape"
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Descrição
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg resize-none"
              />
            </div>
          </div>

          <ImageUploaderField
            label="Foto do Produto"
            value={imageUrl}
            onChange={setImageUrl}
            aspectHint="Ideal: 1:1 ou 4:3"
            onToast={onToast}
          />

          {/* Promotion Section with Live Profit Simulator */}
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-stone-900">
                <Flame className="w-4 h-4 text-amber-600" />
                Ativar Preço Promocional neste Produto
              </span>
              <input
                type="checkbox"
                checked={onSale}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setOnSale(checked);
                  if (checked && (parseFloat(promoPrice) || 0) <= 0) {
                    setPromoPrice(numPrice.toFixed(2));
                  }
                }}
                className="w-4 h-4 accent-amber-600"
              />
            </label>

            {onSale && (
              <div className="space-y-3 pt-2 border-t border-stone-200">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      Desconto (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="99"
                      step="0.5"
                      value={discountPct}
                      onChange={(e) => handleDiscountPctChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono-num border border-stone-200 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      Preço Promocional (R$)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={promoPrice}
                      onChange={(e) => handlePromoPriceChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono-num font-bold border border-stone-200 rounded-lg bg-white text-red-600"
                    />
                  </div>
                </div>

                {/* Real-time Profit Preview before saving */}
                <div
                  className={`rounded-lg p-3 border text-xs space-y-1.5 ${
                    promoMetrics.status === 'loss'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : promoMetrics.status === 'low_margin' || promoMetrics.status === 'breakeven'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      {promoMetrics.status === 'loss' ? (
                        <AlertTriangle className="w-4 h-4 text-red-600" />
                      ) : (
                        <TrendingUp className="w-4 h-4" />
                      )}
                      {promoMetrics.status === 'loss'
                        ? 'Atenção: Preço abaixo do custo (Prejuízo!)'
                        : promoMetrics.status === 'breakeven'
                        ? 'Ponto de equilíbrio (Lucro zero)'
                        : promoMetrics.status === 'low_margin'
                        ? 'Margem promocional baixa (<15%)'
                        : 'Promoção saudável'}
                    </span>
                    <span className="font-mono-num">
                      Desc. máx. s/ prejuízo: {promoMetrics.breakEvenDiscountPct}%
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 font-mono-num">
                    <div>
                      <span className="opacity-70 block text-[10px]">Lucro Promo / un.</span>
                      <span className="font-bold">{formatCurrency(promoMetrics.promoProfit)}</span>
                    </div>
                    <div>
                      <span className="opacity-70 block text-[10px]">Margem Promo</span>
                      <span className="font-bold">{promoMetrics.promoMarginPct}%</span>
                    </div>
                    <div>
                      <span className="opacity-70 block text-[10px]">Lucro Estoque ({numStock}un)</span>
                      <span className="font-bold">{formatCurrency(promoMetrics.stockPromoProfit)}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50"
            >
              {saving ? 'Salvando...' : 'Salvar Produto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
