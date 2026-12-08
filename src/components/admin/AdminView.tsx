import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Package,
  Tags,
  Boxes,
  Calculator,
  Sparkles,
  ShoppingCart,
  Handshake,
  History,
  Users,
  Settings,
  Store,
  LogOut,
  Menu,
  X,
  Plus,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  Check,
  Printer,
  MessageCircle,
  Truck,
  Undo2,
  Search,
  DollarSign,
  Calendar,
  RefreshCw,
  Wallet,
  Download,
} from 'lucide-react';
import {
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  query,
  where,
  runTransaction,
  increment,
} from 'firebase/firestore';
import { auth, db, ADMIN_EMAIL } from '../../lib/firebase';
import {
  exportToCsv,
  formatCurrency,
  formatDate,
  generateOrderId,
  getEffectivePrice,
  mapAuthError,
  maskPhoneValue,
  MONTHS_PT,
  openWhatsAppLink,
  parseDateSafe,
} from '../../lib/utils';
import { recordStockMovements, useAdminRealtimeData } from '../../hooks/useRealtimeStore';
import { SmartImage } from '../SmartImage';
import { ImageUploaderField } from '../ImageUploaderField';
import { ProductModal } from './ProductModal';
import { PromoCalculatorTab } from './PromoCalculatorTab';
import { SeasonalBannersTab } from './SeasonalBannersTab';
import { InventoryTab } from './InventoryTab';
import { FinanceTab } from './FinanceTab';
import type {
  CustomerProfile,
  Order,
  OrderStatus,
  Product,
  SeasonalBanner,
  StoreSettings,
} from '../../types/store';

type AdminTab =
  | 'dashboard'
  | 'finance'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'promo-calc'
  | 'banners'
  | 'manual-sale'
  | 'fiado'
  | 'payment-history'
  | 'clients'
  | 'settings';

interface AdminViewProps {
  user: User | null;
  isAdmin: boolean;
  products: Product[];
  categories: string[];
  settings: StoreSettings;
  seasonalBanners: SeasonalBanner[];
  onBackToStore: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warn') => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  user,
  isAdmin,
  products,
  categories,
  settings,
  seasonalBanners,
  onBackToStore,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Admin Login Form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, loginEmail.trim(), loginPass);
      if ((cred.user.email || '').toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
        await signOut(auth);
        throw { code: 'auth/not-admin' };
      }
      onToast('Acesso administrativo liberado.', 'success');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      onToast(mapAuthError(code), 'error');
    } finally {
      setLoginBusy(false);
    }
  };

  const {
    orders,
    clients,
    paymentHistory,
    stockMovements,
    expenses,
    loading: adminDataLoading,
    error: adminDataError,
    refresh: refreshAdminData,
  } = useAdminRealtimeData(Boolean(user && isAdmin));

  // Dashboard filters — default to 'all' so no historical sales are hidden on load
  const now = new Date();
  const [dashPreset, setDashPreset] = useState<'all' | 'today' | '7d' | 'month' | 'custom'>('all');
  const [dashMonth, setDashMonth] = useState<string>('all');
  const [dashYear, setDashYear] = useState<string>('all');

  const availableYears = useMemo(() => {
    const years = new Set<number>([now.getFullYear(), now.getFullYear() - 1]);
    orders.forEach((o) => {
      const d = parseDateSafe(o.createdAt);
      if (d) years.add(d.getFullYear());
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [orders]);

  const dashMetrics = useMemo(() => {
    const filterByMonth = dashMonth !== 'all';
    const filterByYear = dashYear !== 'all';
    const mNum = filterByMonth ? parseInt(dashMonth, 10) : null;
    const yNum = filterByYear ? parseInt(dashYear, 10) : null;
    const refNow = new Date();
    const todayStr = refNow.toISOString().slice(0, 10);
    const todayZero = new Date(refNow);
    todayZero.setHours(0, 0, 0, 0);
    const sevenDaysAgo = new Date(refNow);
    sevenDaysAgo.setDate(refNow.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const isDateInDashPeriod = (rawDate: unknown): boolean => {
      const d = parseDateSafe(rawDate);
      if (dashPreset === 'all') return true;
      if (!d) return false;
      if (dashPreset === 'today') return d.toISOString().slice(0, 10) === todayStr;
      if (dashPreset === '7d') return d >= sevenDaysAgo;
      if (dashPreset === 'month') {
        return d.getMonth() === refNow.getMonth() && d.getFullYear() === refNow.getFullYear();
      }
      const matchMonth = !filterByMonth || d.getMonth() === mNum;
      const matchYear = !filterByYear || d.getFullYear() === yNum;
      return matchMonth && matchYear;
    };

    let revenue = 0;
    let profit = 0;
    let salesCount = 0;
    let fiadoOpen = 0;
    let fiadoOverdue = 0;
    const salesOfPeriod: Array<Order & { _profit: number }> = [];
    const monthlyRev: Record<string, number> = {};
    const monthlyProf: Record<string, number> = {};
    const productQty: Record<string, number> = {};
    const payStats: Record<string, { label: string; total: number; count: number }> = {
      pix: { label: 'PIX', total: 0, count: 0 },
      cartao: { label: 'Cartão', total: 0, count: 0 },
      dinheiro: { label: 'Dinheiro', total: 0, count: 0 },
      avista: { label: 'À Vista (PDV)', total: 0, count: 0 },
      fiado: { label: 'Fiado / Parcelado', total: 0, count: 0 },
    };

    orders.forEach((o) => {
      const d = parseDateSafe(o.createdAt);
      const oMonth = d ? d.getMonth() : -1;
      const oYear = d ? d.getFullYear() : -1;
      const inPeriod = isDateInDashPeriod(o.createdAt);

      const isFiadoOrder =
        o.paymentType === 'fiado' ||
        o.paymentType === 'parcelado' ||
        o.status === 'Fiado';

      if (isFiadoOrder && o.status !== 'Cancelado') {
        const insts = Array.isArray(o.installments) ? o.installments : [];
        if (insts.length > 0) {
          insts.forEach((inst) => {
            if (inst.status !== 'paid') {
              const rem = Math.max(
                0,
                (Number(inst.amount) || 0) - (Number(inst.paidAmount) || 0)
              );
              fiadoOpen += rem;
              const due = parseDateSafe(inst.dueDate);
              if (due && due < todayZero) {
                fiadoOverdue += rem;
              }
            }
          });
        } else if (o.status === 'Fiado') {
          const rem = Math.max(
            0,
            (Number(o.totalDebt ?? o.finalizedValue ?? o.subtotal) || 0) -
              (Number(o.totalPaid) || 0)
          );
          fiadoOpen += rem;
        }
      }

      if (
        o.status === 'Concluído' ||
        o.status === 'Entregue' ||
        o.status === 'Pago'
      ) {
        const val = Number(o.finalizedValue ?? o.subtotal) || 0;
        let cost = 0;
        (o.products || []).forEach((p) => {
          const qty = Number(p.quantity) || 0;
          cost += (Number(p.costPrice) || 0) * qty;
          if (p.name) {
            productQty[p.name] = (productQty[p.name] || 0) + qty;
          }
        });
        const luc = val - cost;
        if (d) {
          const key = `${oYear}-${String(oMonth + 1).padStart(2, '0')}`;
          monthlyRev[key] = (monthlyRev[key] || 0) + val;
          monthlyProf[key] = (monthlyProf[key] || 0) + luc;
        }

        if (inPeriod) {
          revenue += val;
          profit += luc;
          salesCount++;
          salesOfPeriod.push({ ...o, _profit: luc });

          const ptKey =
            o.paymentType === 'fiado' || o.paymentType === 'parcelado'
              ? 'fiado'
              : o.paymentType || 'avista';
          if (!payStats[ptKey]) {
            payStats[ptKey] = { label: ptKey.toUpperCase(), total: 0, count: 0 };
          }
          payStats[ptKey].total += val;
          payStats[ptKey].count++;
        }
      }
    });

    const expensesTotal = expenses
      .filter((e) => isDateInDashPeriod(e.date || e.createdAt))
      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
    const netProfit = profit - expensesTotal;

    const lowStockCount = products.filter(
      (p) => p.active !== false && (p.stock ?? 0) <= (p.minimumStock ?? 5)
    ).length;

    const last6 = Array.from({ length: 6 }, (_, idx) => {
      const dd = new Date();
      dd.setMonth(dd.getMonth() - (5 - idx));
      const key = `${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, '0')}`;
      return {
        key,
        label: `${MONTHS_PT[dd.getMonth()].slice(0, 3)}/${String(dd.getFullYear()).slice(2)}`,
        revenue: monthlyRev[key] || 0,
        profit: monthlyProf[key] || 0,
      };
    });

    const top10 = Object.entries(productQty)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);

    return {
      revenue,
      profit,
      expensesTotal,
      netProfit,
      salesCount,
      ticket: salesCount > 0 ? revenue / salesCount : 0,
      lowStockCount,
      clientsCount: clients.length,
      fiadoOpen,
      fiadoOverdue,
      salesOfPeriod,
      last6,
      top10,
      paymentBreakdown: Object.values(payStats).filter((x) => x.count > 0 || x.total > 0),
    };
  }, [orders, products, clients, expenses, dashPreset, dashMonth, dashYear]);

  const newOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'Novo').length,
    [orders]
  );

  // Orders Management
  const [orderSearch, setOrderSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'concluded' | 'cancelled' | 'fiado'>('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [checklistState, setChecklistState] = useState<Record<number, boolean>>({});
  const [orderStatusEdit, setOrderStatusEdit] = useState<OrderStatus>('Novo');
  const [trackingType, setTrackingType] = useState<'correios' | 'link'>('correios');
  const [trackingCode, setTrackingCode] = useState('');
  const [trackingLink, setTrackingLink] = useState('');
  const [finalizeVal, setFinalizeVal] = useState('0');
  const [printLabelOrder, setPrintLabelOrder] = useState<Order | null>(null);
  const [convertFiadoModal, setConvertFiadoModal] = useState<{
    order: Order;
    parcelas: number;
    dates: string[];
    notifyWa: boolean;
  } | null>(null);

  const openOrderDetail = (o: Order) => {
    setSelectedOrder(o);
    setChecklistState({});
    setOrderStatusEdit(o.status);
    setTrackingType(o.trackingType || 'correios');
    setTrackingCode(o.trackingCode || '');
    setTrackingLink(o.trackingLink || '');
    setFinalizeVal(String(o.finalizedValue || o.subtotal || 0));
  };

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderFilter === 'pending' && (o.status === 'Concluído' || o.status === 'Entregue' || o.status === 'Cancelado')) {
        return false;
      }
      if (orderFilter === 'concluded' && o.status !== 'Concluído' && o.status !== 'Entregue') {
        return false;
      }
      if (orderFilter === 'cancelled' && o.status !== 'Cancelado') return false;
      if (orderFilter === 'fiado' && o.paymentType !== 'fiado' && o.paymentType !== 'parcelado') {
        return false;
      }
      if (q) {
        const hay = `${o.orderId} ${o.customerName} ${o.customerWhatsapp} ${o.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, orderFilter, orderSearch]);

  const handleSaveOrderStatus = async () => {
    if (!selectedOrder) return;
    if (
      orderStatusEdit === 'Cancelado' &&
      selectedOrder.status !== 'Cancelado' &&
      selectedOrder.stockDeducted
    ) {
      const restock = window.confirm(
        'Este pedido já havia dado baixa no estoque. Deseja devolver os produtos ao estoque ao cancelar?'
      );
      try {
        if (restock) {
          const movements: Array<{
            productId: string;
            productName: string;
            previousStock: number;
            delta: number;
            newStock: number;
            reason: 'estorno';
            referenceId: string;
          }> = [];

          await runTransaction(db, async (tx) => {
            const pRefs = selectedOrder.products
              .filter((p) => p.productId)
              .map((p) => ({ item: p, ref: doc(db, 'products', p.productId) }));
            const pSnaps = await Promise.all(pRefs.map((x) => tx.get(x.ref)));

            pRefs.forEach(({ item }, idx) => {
              if (pSnaps[idx].exists()) {
                const prev = pSnaps[idx].data().stock ?? 0;
                movements.push({
                  productId: item.productId,
                  productName: item.name,
                  previousStock: prev,
                  delta: item.quantity,
                  newStock: prev + item.quantity,
                  reason: 'estorno',
                  referenceId: selectedOrder.orderId,
                });
                tx.update(pRefs[idx].ref, { stock: increment(item.quantity) });
              }
            });

            tx.update(doc(db, 'orders', selectedOrder.docId), {
              status: 'Cancelado',
              stockDeducted: false,
              cancelledAt: new Date().toISOString(),
              cancelReason: 'Cancelado com devolução ao estoque',
              updatedAt: new Date().toISOString(),
            });
          });
          await recordStockMovements(movements);
        } else {
          await updateDoc(doc(db, 'orders', selectedOrder.docId), {
            status: 'Cancelado',
            cancelledAt: new Date().toISOString(),
            cancelReason: 'Cancelado pelo admin',
            updatedAt: new Date().toISOString(),
          });
        }
        onToast('Pedido cancelado com sucesso.', 'info');
        setSelectedOrder(null);
      } catch {
        onToast('Erro ao cancelar pedido.', 'error');
      }
      return;
    }

    try {
      await updateDoc(doc(db, 'orders', selectedOrder.docId), {
        status: orderStatusEdit,
        updatedAt: new Date().toISOString(),
      });
      onToast(`Status atualizado para "${orderStatusEdit}".`, 'success');
      setSelectedOrder({ ...selectedOrder, status: orderStatusEdit });
    } catch {
      onToast('Erro ao atualizar status.', 'error');
    }
  };

  const handleFinalizeOrder = async () => {
    if (!selectedOrder) return;
    const finalVal = parseFloat(finalizeVal) || 0;
    try {
      const orderRef = doc(db, 'orders', selectedOrder.docId);
      if (!selectedOrder.stockDeducted) {
        const movements: Array<{
          productId: string;
          productName: string;
          previousStock: number;
          delta: number;
          newStock: number;
          reason: 'venda_online';
          referenceId: string;
        }> = [];
        await runTransaction(db, async (tx) => {
          const valid = selectedOrder.products.filter((p) => p.productId);
          const refs = valid.map((p) => doc(db, 'products', p.productId));
          const snaps = await Promise.all(refs.map((r) => tx.get(r)));
          for (let i = 0; i < valid.length; i++) {
            const snap = snaps[i];
            if (snap && snap.exists()) {
              const cur = snap.data().stock ?? 0;
              if (cur < valid[i].quantity) {
                throw new Error(`Estoque insuficiente: ${valid[i].name}`);
              }
              movements.push({
                productId: valid[i].productId,
                productName: valid[i].name,
                previousStock: cur,
                delta: -valid[i].quantity,
                newStock: cur - valid[i].quantity,
                reason: 'venda_online',
                referenceId: selectedOrder.orderId,
              });
            }
          }
          for (let i = 0; i < valid.length; i++) {
            if (snaps[i].exists()) {
              tx.update(refs[i], { stock: increment(-valid[i].quantity) });
            }
          }
          tx.update(orderRef, {
            status: 'Concluído',
            finalizedValue: finalVal,
            stockDeducted: true,
            updatedAt: new Date().toISOString(),
          });
        });
        await recordStockMovements(movements);
      } else {
        await updateDoc(orderRef, {
          status: 'Concluído',
          finalizedValue: finalVal,
          updatedAt: new Date().toISOString(),
        });
      }
      onToast('Pedido concluído com sucesso!', 'success');
      setSelectedOrder(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao concluir pedido.', 'error');
    }
  };

  const handleSaveTracking = async () => {
    if (!selectedOrder) return;
    if (!trackingCode.trim()) {
      onToast('Informe o código de rastreio.', 'warn');
      return;
    }
    try {
      await updateDoc(doc(db, 'orders', selectedOrder.docId), {
        trackingCode: trackingCode.trim(),
        trackingType,
        trackingLink: trackingLink.trim(),
        updatedAt: new Date().toISOString(),
      });
      onToast('Rastreio salvo!', 'success');
    } catch {
      onToast('Erro ao salvar rastreio.', 'error');
    }
  };

  const handleDeleteOrder = async (o: Order) => {
    if (!window.confirm(`Excluir permanentemente o pedido ${o.orderId}?`)) return;
    try {
      await deleteDoc(doc(db, 'orders', o.docId));
      const histSnap = await getDocs(
        query(collection(db, 'paymentHistory'), where('docId', '==', o.docId))
      );
      await Promise.all(histSnap.docs.map((d) => deleteDoc(d.ref)));
      onToast(`Pedido ${o.orderId} excluído.`, 'info');
      setSelectedOrder(null);
    } catch {
      onToast('Erro ao excluir pedido.', 'error');
    }
  };

  const handlePrintShippingLabel = (o: Order) => {
    if (!o.address?.street) {
      onToast('Pedido sem endereço de entrega cadastrado.', 'warn');
      return;
    }
    setPrintLabelOrder(o);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleOpenConvertFiado = (o: Order) => {
    const d1 = new Date();
    d1.setMonth(d1.getMonth() + 1);
    setConvertFiadoModal({
      order: o,
      parcelas: 1,
      dates: [d1.toISOString().slice(0, 10)],
      notifyWa: true,
    });
  };

  const handleConfirmConvertFiado = async () => {
    if (!convertFiadoModal) return;
    const { order, parcelas, dates, notifyWa } = convertFiadoModal;
    const total = order.finalizedValue || order.subtotal || 0;
    const base = +(total / parcelas).toFixed(2);
    const installments = Array.from({ length: parcelas }, (_, i) => ({
      number: i + 1,
      dueDate: dates[i] || '',
      amount: i < parcelas - 1 ? base : +(total - base * (parcelas - 1)).toFixed(2),
      status: 'pending' as const,
      paidAt: null,
      paidAmount: 0,
    }));
    if (installments.some((x) => !x.dueDate)) {
      onToast('Preencha todas as datas de vencimento.', 'error');
      return;
    }
    try {
      await updateDoc(doc(db, 'orders', order.docId), {
        paymentType: parcelas > 1 ? 'parcelado' : 'fiado',
        installments,
        totalDebt: total,
        totalPaid: 0,
        status: 'Fiado',
        updatedAt: new Date().toISOString(),
      });
      if (notifyWa && order.customerWhatsapp) {
        let msg = `Olá ${order.customerName}! Pedido *${order.orderId}* registrado como *${
          parcelas > 1 ? 'Parcelado' : 'Fiado'
        }* (${formatCurrency(total)}).\n\n*Vencimentos:*\n`;
        installments.forEach((inst) => {
          msg += `• Parcela ${inst.number}: ${formatCurrency(inst.amount)} — ${formatDate(
            inst.dueDate
          )}\n`;
        });
        openWhatsAppLink(order.customerWhatsapp, msg);
      }
      onToast('Pedido convertido para Fiado/Parcelado!', 'success');
      setConvertFiadoModal(null);
      setSelectedOrder(null);
    } catch {
      onToast('Erro ao converter pedido.', 'error');
    }
  };

  // Products & Categories Management
  const [prodSearch, setProdSearch] = useState('');
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products
      .filter((p) => p.active !== false)
      .filter((p) =>
        q ? `${p.name} ${p.category} ${p.flavor}`.toLowerCase().includes(q) : true
      );
  }, [products, prodSearch]);

  const handleAddCategory = async () => {
    const slug = newCatInput
      .trim()
      .toLowerCase()
      .replace(/[<>"'/\\]/g, '')
      .replace(/\s+/g, '-');
    if (slug.length < 2) {
      onToast('Digite um nome válido para a categoria.', 'error');
      return;
    }
    if (categories.includes(slug)) {
      onToast('Categoria já existe.', 'warn');
      return;
    }
    try {
      await setDoc(doc(db, 'settings', 'categories'), {
        list: [...categories, slug],
      });
      setNewCatInput('');
      onToast(`Categoria "${slug}" adicionada!`, 'success');
    } catch {
      onToast('Erro ao salvar categoria.', 'error');
    }
  };

  const handleRemoveCategory = async (cat: string) => {
    if (!window.confirm(`Remover categoria "${cat}"?`)) return;
    try {
      await setDoc(doc(db, 'settings', 'categories'), {
        list: categories.filter((c) => c !== cat),
      });
      onToast(`Categoria "${cat}" removida.`, 'info');
    } catch {
      onToast('Erro ao remover categoria.', 'error');
    }
  };

  // Manual Sale (PDV)
  const [msItems, setMsItems] = useState<
    Array<{ productId: string; name: string; price: number; costPrice: number; quantity: number }>
  >([{ productId: '', name: '', price: 0, costPrice: 0, quantity: 1 }]);
  const [msCustomerName, setMsCustomerName] = useState('');
  const [msCustomerWa, setMsCustomerWa] = useState('');
  const [msCustomerEmail, setMsCustomerEmail] = useState('');
  const [msPayment, setMsPayment] = useState<'avista' | 'fiado' | 'parcelado'>('avista');
  const [msParcelas, setMsParcelas] = useState<number>(1);
  const [msDates, setMsDates] = useState<string[]>(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return [d.toISOString().slice(0, 10)];
  });
  const [msInterest, setMsInterest] = useState('0');
  const [msDiscount, setMsDiscount] = useState('0');
  const [msDelivery, setMsDelivery] = useState<'pickup' | 'delivery'>('pickup');
  const [msAddress, setMsAddress] = useState({ street: '', neighborhood: '', city: '', state: '' });
  const [msNote, setMsNote] = useState('');
  const [msSaving, setMsSaving] = useState(false);

  const msSubtotal = msItems.reduce((a, i) => a + i.price * i.quantity, 0);
  const msInterestNum = parseFloat(msInterest) || 0;
  const msDiscountNum = parseFloat(msDiscount) || 0;
  const msTotal = Math.max(0, msSubtotal + msInterestNum - msDiscountNum);

  const handleMsParcelasChange = (n: number) => {
    setMsParcelas(n);
    const today = new Date();
    setMsDates(
      Array.from({ length: n }, (_, i) => {
        const d = new Date(today);
        d.setMonth(d.getMonth() + i + 1);
        return d.toISOString().slice(0, 10);
      })
    );
  };

  const handleMsSave = async () => {
    const cleanWa = msCustomerWa.replace(/\D/g, '');
    if (!msCustomerName.trim()) {
      onToast('Informe o nome do cliente.', 'error');
      return;
    }
    if (cleanWa.length < 10) {
      onToast('Informe um WhatsApp válido.', 'error');
      return;
    }
    const validItems = msItems.filter((i) => i.productId && i.quantity > 0);
    if (!validItems.length) {
      onToast('Adicione pelo menos 1 produto.', 'error');
      return;
    }
    if (msTotal <= 0) {
      onToast('Total da venda deve ser maior que zero.', 'error');
      return;
    }

    const numParcelas = msPayment === 'fiado' ? 1 : msPayment === 'parcelado' ? msParcelas : 0;
    const base = numParcelas > 0 ? +(msTotal / numParcelas).toFixed(2) : 0;
    const installments =
      numParcelas > 0
        ? Array.from({ length: numParcelas }, (_, i) => ({
            number: i + 1,
            dueDate: msDates[i] || '',
            amount:
              i < numParcelas - 1 ? base : +(msTotal - base * (numParcelas - 1)).toFixed(2),
            status: 'pending' as const,
            paidAt: null,
            paidAmount: 0,
          }))
        : [];

    if (installments.some((x) => !x.dueDate)) {
      onToast('Preencha todas as datas de vencimento.', 'error');
      return;
    }

    const waWin = window.open('', '_blank');
    setMsSaving(true);

    try {
      const orderId = generateOrderId();
      const orderPayload: Omit<Order, 'docId'> = {
        orderId,
        customerId: 'manual',
        isManual: true,
        customerName: msCustomerName.trim(),
        customerWhatsapp: cleanWa,
        customerEmail: msCustomerEmail.trim(),
        products: validItems,
        subtotalProducts: msSubtotal,
        interestAmount: msInterestNum,
        discountAmount: msDiscountNum,
        subtotal: msSubtotal,
        finalizedValue: msTotal,
        deliveryType: msDelivery,
        address: msDelivery === 'delivery' ? { ...msAddress } : {},
        note: msNote.trim(),
        paymentType: msPayment,
        installments,
        totalDebt: numParcelas > 0 ? msTotal : 0,
        totalPaid: 0,
        status: msPayment === 'avista' ? 'Pago' : 'Fiado',
        stockDeducted: true,
        createdAt: new Date().toISOString(),
      };

      const movements: Array<{
        productId: string;
        productName: string;
        previousStock: number;
        delta: number;
        newStock: number;
        reason: 'venda_manual';
        referenceId: string;
      }> = [];

      await runTransaction(db, async (tx) => {
        const refs = validItems.map((i) => doc(db, 'products', i.productId));
        const snaps = await Promise.all(refs.map((r) => tx.get(r)));
        for (let i = 0; i < validItems.length; i++) {
          const snap = snaps[i];
          if (!snap || !snap.exists()) {
            throw new Error(`Produto "${validItems[i].name}" não encontrado.`);
          }
          const st = snap.data().stock ?? 0;
          if (st < validItems[i].quantity) {
            throw new Error(
              `Estoque insuficiente para "${validItems[i].name}" (disponível: ${st}).`
            );
          }
          movements.push({
            productId: validItems[i].productId,
            productName: validItems[i].name,
            previousStock: st,
            delta: -validItems[i].quantity,
            newStock: st - validItems[i].quantity,
            reason: 'venda_manual',
            referenceId: orderId,
          });
        }
        for (let i = 0; i < validItems.length; i++) {
          tx.update(refs[i], { stock: increment(-validItems[i].quantity) });
        }
        tx.set(doc(collection(db, 'orders')), orderPayload);
      });

      await recordStockMovements(movements);

      let msg = `Venda Registrada *${orderId}*\n*Cliente:* ${orderPayload.customerName}\n\n*Produtos:*\n`;
      validItems.forEach((i) => {
        msg += `• ${i.name} x${i.quantity} = ${formatCurrency(i.price * i.quantity)}\n`;
      });
      msg += `\n*Total Final:* ${formatCurrency(msTotal)}`;
      if (installments.length) {
        msg += `\n\n*Vencimentos:*\n`;
        installments.forEach((inst) => {
          msg += `• Parcela ${inst.number}: ${formatCurrency(inst.amount)} (${formatDate(
            inst.dueDate
          )})\n`;
        });
      }
      openWhatsAppLink(cleanWa, msg, waWin);

      // Reset POS
      setMsItems([{ productId: '', name: '', price: 0, costPrice: 0, quantity: 1 }]);
      setMsCustomerName('');
      setMsCustomerWa('');
      setMsCustomerEmail('');
      setMsInterest('0');
      setMsDiscount('0');
      setMsNote('');
      onToast(`Venda ${orderId} registrada e estoque atualizado!`, 'success');
      setActiveTab('orders');
    } catch (err) {
      if (waWin && !waWin.closed) waWin.close();
      onToast(err instanceof Error ? err.message : 'Erro ao registrar venda.', 'error');
    } finally {
      setMsSaving(false);
    }
  };

  // Fiado State
  const [fiadoSearch, setFiadoSearch] = useState('');
  const [fiadoFilter, setFiadoFilter] = useState<'open' | 'overdue' | 'today' | 'paid' | 'all'>('open');
  const [payModal, setPayModal] = useState<{
    order: Order;
    instIdx: number;
    amount: string;
    note: string;
    notifyWa: boolean;
  } | null>(null);

  const fiadoOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          (o.paymentType === 'fiado' ||
            o.paymentType === 'parcelado' ||
            o.status === 'Fiado') &&
          o.status !== 'Cancelado'
      ),
    [orders]
  );

  const filteredFiado = useMemo(() => {
    const q = fiadoSearch.trim().toLowerCase();
    const todayZero = new Date();
    todayZero.setHours(0, 0, 0, 0);
    const todayStr = todayZero.toISOString().slice(0, 10);

    return fiadoOrders.filter((o) => {
      if (q && !(o.customerName || '').toLowerCase().includes(q)) return false;
      const insts = o.installments || [];
      const allPaid = insts.every((i) => i.status === 'paid');
      const hasOverdue = insts.some(
        (i) => i.status === 'pending' && i.dueDate && new Date(`${i.dueDate}T12:00:00`) < todayZero
      );
      const hasToday = insts.some((i) => i.status === 'pending' && i.dueDate === todayStr);
      if (fiadoFilter === 'paid') return allPaid;
      if (fiadoFilter === 'open') return !allPaid;
      if (fiadoFilter === 'overdue') return hasOverdue;
      if (fiadoFilter === 'today') return hasToday;
      return true;
    });
  }, [fiadoOrders, fiadoFilter, fiadoSearch]);

  const debtorCustomers = useMemo(() => {
    const todayZero = new Date();
    todayZero.setHours(0, 0, 0, 0);
    const map = new Map<
      string,
      {
        name: string;
        whatsapp: string;
        ordersCount: number;
        totalOwed: number;
        overdueAmount: number;
        orderIds: string[];
      }
    >();
    fiadoOrders.forEach((o) => {
      const insts = o.installments || [];
      let owed = 0;
      let overdue = 0;
      if (insts.length > 0) {
        insts.forEach((i) => {
          if (i.status !== 'paid') {
            const rem = Math.max(0, (Number(i.amount) || 0) - (Number(i.paidAmount) || 0));
            owed += rem;
            const due = parseDateSafe(i.dueDate);
            if (due && due < todayZero) overdue += rem;
          }
        });
      } else if (o.status === 'Fiado') {
        owed = Math.max(
          0,
          (Number(o.totalDebt ?? o.finalizedValue ?? o.subtotal) || 0) - (Number(o.totalPaid) || 0)
        );
      }
      if (owed <= 0) return;
      const key = `${(o.customerWhatsapp || '').replace(/\D/g, '') || o.customerName}`.toLowerCase();
      const prev = map.get(key) || {
        name: o.customerName || 'Cliente',
        whatsapp: o.customerWhatsapp || '',
        ordersCount: 0,
        totalOwed: 0,
        overdueAmount: 0,
        orderIds: [],
      };
      prev.ordersCount += 1;
      prev.totalOwed += owed;
      prev.overdueAmount += overdue;
      prev.orderIds.push(o.orderId);
      if (!prev.whatsapp && o.customerWhatsapp) prev.whatsapp = o.customerWhatsapp;
      map.set(key, prev);
    });
    return Array.from(map.values()).sort((a, b) => b.totalOwed - a.totalOwed);
  }, [fiadoOrders]);

  const handleRegisterInstallmentPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    const paidNow = parseFloat(payModal.amount) || 0;
    if (paidNow <= 0) {
      onToast('Informe um valor válido.', 'error');
      return;
    }
    const o = payModal.order;
    const insts = (o.installments || []).map((i) => ({ ...i }));
    let surplus = paidNow;
    for (let i = payModal.instIdx; i < insts.length && surplus > 0; i++) {
      if (insts[i].status === 'pending') {
        const rem = insts[i].amount - (insts[i].paidAmount || 0);
        if (surplus >= rem) {
          surplus -= rem;
          insts[i].paidAmount = insts[i].amount;
          insts[i].status = 'paid';
          insts[i].paidAt = new Date().toISOString();
        } else {
          insts[i].paidAmount = (insts[i].paidAmount || 0) + surplus;
          surplus = 0;
        }
      }
    }
    const totalPaid = insts.reduce((a, i) => a + (i.paidAmount || 0), 0);
    const allPaid = insts.every((i) => i.status === 'paid');
    try {
      await updateDoc(doc(db, 'orders', o.docId), {
        installments: insts,
        totalPaid,
        status: allPaid ? 'Concluído' : 'Fiado',
        updatedAt: new Date().toISOString(),
      });
      await addDoc(collection(db, 'paymentHistory'), {
        orderId: o.orderId,
        docId: o.docId,
        customerName: o.customerName || '',
        customerWhatsapp: o.customerWhatsapp || '',
        amount: paidNow,
        note: payModal.note || `Parcela ${payModal.instIdx + 1}`,
        allPaid,
        paymentType: o.paymentType,
        createdAt: new Date().toISOString(),
      });
      if (payModal.notifyWa && o.customerWhatsapp) {
        const remaining = insts.reduce((a, i) => a + (i.amount - (i.paidAmount || 0)), 0);
        const msg = allPaid
          ? `Olá ${o.customerName}! Pagamento de ${formatCurrency(
              paidNow
            )} confirmado. Pedido *${o.orderId}* totalmente quitado!`
          : `Olá ${o.customerName}! Pagamento de ${formatCurrency(
              paidNow
            )} registrado no pedido *${o.orderId}*. Saldo restante: ${formatCurrency(remaining)}.`;
        openWhatsAppLink(o.customerWhatsapp, msg);
      }
      onToast(allPaid ? 'Fiado quitado!' : 'Pagamento registrado!', 'success');
      setPayModal(null);
    } catch {
      onToast('Erro ao registrar pagamento.', 'error');
    }
  };

  const handleQuitarTudo = async (o: Order) => {
    const remaining = (o.installments || []).reduce(
      (a, i) => a + (i.amount - (i.paidAmount || 0)),
      0
    );
    if (remaining <= 0) return;
    if (!window.confirm(`Quitar saldo restante de ${formatCurrency(remaining)}?`)) return;
    const nowIso = new Date().toISOString();
    const insts = (o.installments || []).map((i) => ({
      ...i,
      status: 'paid' as const,
      paidAmount: i.amount,
      paidAt: i.paidAt || nowIso,
    }));
    const totalPaid = insts.reduce((a, i) => a + i.amount, 0);
    try {
      await updateDoc(doc(db, 'orders', o.docId), {
        installments: insts,
        totalPaid,
        status: 'Concluído',
        updatedAt: nowIso,
      });
      await addDoc(collection(db, 'paymentHistory'), {
        orderId: o.orderId,
        docId: o.docId,
        customerName: o.customerName || '',
        customerWhatsapp: o.customerWhatsapp || '',
        amount: remaining,
        note: 'Quitação total',
        allPaid: true,
        paymentType: o.paymentType,
        createdAt: nowIso,
      });
      onToast('Dívida quitada com sucesso!', 'success');
    } catch {
      onToast('Erro ao quitar fiado.', 'error');
    }
  };

  // Payment History Filters
  const [histFrom, setHistFrom] = useState('');
  const [histTo, setHistTo] = useState('');
  const filteredPayments = useMemo(() => {
    return paymentHistory.filter((r) => {
      if (histFrom && r.createdAt < histFrom) return false;
      if (histTo && r.createdAt > `${histTo}T23:59:59`) return false;
      return true;
    });
  }, [paymentHistory, histFrom, histTo]);
  const totalPaymentsPeriod = filteredPayments.reduce((a, r) => a + (r.amount || 0), 0);

  // Clients
  const [clientSearch, setClientSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState<CustomerProfile | null>(null);
  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    return clients.filter((c) =>
      q ? `${c.name} ${c.email} ${c.whatsapp}`.toLowerCase().includes(q) : true
    );
  }, [clients, clientSearch]);

  // Store Settings Form
  const [setForm, setSetForm] = useState<StoreSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setSetForm(settings);
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await setDoc(doc(db, 'settings', 'general'), {
        ...setForm,
        whatsapp: (setForm.whatsapp || '').replace(/\D/g, ''),
        updatedAt: new Date().toISOString(),
      });
      onToast('Configurações da loja salvas!', 'success');
    } catch {
      onToast('Erro ao salvar configurações.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // If not logged in as admin, render Admin Auth Gate
  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-stone-200 shadow-lg max-w-sm w-full p-6 space-y-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider">
              Acesso Restrito
            </p>
            <h2 className="font-display text-2xl font-bold text-stone-900">
              Painel Administrativo
            </h2>
            <p className="text-xs text-stone-500">
              Entre com sua conta de administrador para gerenciar estoque, pedidos e campanhas.
            </p>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-3">
            <input
              type="email"
              required
              placeholder="E-mail administrador"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              className="w-full px-3 py-2.5 text-sm border border-stone-200 rounded-lg"
            />
            <input
              type="password"
              required
              placeholder="Senha"
              value={loginPass}
              onChange={(e) => setLoginPass(e.target.value)}
              className="w-full px-3 py-2.5 text-sm border border-stone-200 rounded-lg"
            />
            <button
              type="submit"
              disabled={loginBusy}
              className="w-full py-3 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50"
            >
              {loginBusy ? 'Verificando...' : 'Entrar no Painel'}
            </button>
          </form>

          <div className="flex items-center justify-between text-xs pt-1 border-t border-stone-100">
            <button
              type="button"
              onClick={async () => {
                const target = loginEmail.trim() || window.prompt('E-mail para recuperação:') || '';
                if (!target) return;
                try {
                  await sendPasswordResetEmail(auth, target);
                  onToast('Link de recuperação enviado!', 'info');
                } catch (err: unknown) {
                  onToast(mapAuthError((err as { code?: string })?.code), 'error');
                }
              }}
              className="text-amber-700 hover:underline font-medium"
            >
              Esqueci a senha
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              className="text-stone-600 hover:text-stone-900 font-medium"
            >
              ← Voltar à loja
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'finance', label: 'Financeiro & Caixa', icon: Wallet },
    { id: 'orders', label: 'Pedidos', icon: Package, badge: newOrdersCount },
    { id: 'products', label: 'Produtos', icon: Tags },
    { id: 'inventory', label: 'Estoque Tempo Real', icon: Boxes },
    { id: 'promo-calc', label: 'Calc. Promoções', icon: Calculator },
    { id: 'banners', label: 'Banners Sazonais', icon: Sparkles },
    { id: 'manual-sale', label: 'Venda Manual', icon: ShoppingCart },
    { id: 'fiado', label: 'Fiado / Parcelado', icon: Handshake },
    { id: 'payment-history', label: 'Histórico Pag.', icon: History },
    { id: 'clients', label: 'Clientes', icon: Users },
    { id: 'settings', label: 'Configurações', icon: Settings },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label || 'Painel';

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 flex">
      {/* Sidebar Desktop + Mobile Drawer */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-stone-950 text-stone-300 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-4 border-b border-stone-800 flex items-center justify-between">
          <div className="min-w-0">
            <p className="font-display font-bold text-white text-sm truncate">
              {settings.storeName || 'Tabacaria Admin'}
            </p>
            <p className="text-[11px] text-stone-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-stone-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5 scrollbar-thin">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-amber-500 text-stone-950 font-semibold'
                    : 'text-stone-400 hover:text-white hover:bg-stone-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-red-600 text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-stone-800 space-y-1">
          <button
            type="button"
            onClick={onBackToStore}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-stone-300 hover:text-white hover:bg-stone-900"
          >
            <Store className="w-4 h-4" />
            Ver Loja Online
          </button>
          <button
            type="button"
            onClick={async () => {
              await signOut(auth);
              onToast('Sessão encerrada.', 'info');
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-red-400 hover:bg-stone-900"
          >
            <LogOut className="w-4 h-4" />
            Sair
          </button>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
        />
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Top Admin Header */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-stone-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-stone-200 text-stone-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-stone-500 truncate">
              <span className="hidden sm:inline">Admin</span>
              <span className="hidden sm:inline">/</span>
              <span className="font-semibold text-stone-900 truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('manual-sale')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Venda Manual
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 whitespace-nowrap"
            >
              <Store className="w-3.5 h-3.5" />
              Abrir Loja
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {/* 1. DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {adminDataError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-3">
                  <span>Erro ao sincronizar dados: {adminDataError}</span>
                  <button
                    type="button"
                    onClick={refreshAdminData}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold shrink-0"
                  >
                    Tentar novamente
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-bold text-stone-900">Dashboard</h2>
                  <p className="text-xs text-stone-500">
                    Período:{' '}
                    {dashPreset === 'today'
                      ? 'Hoje'
                      : dashPreset === '7d'
                      ? 'Últimos 7 dias'
                      : dashPreset === 'month'
                      ? 'Este Mês'
                      : dashPreset === 'all' || (dashMonth === 'all' && dashYear === 'all')
                      ? 'Todo o histórico'
                      : dashMonth === 'all'
                      ? `Ano ${dashYear}`
                      : `${MONTHS_PT[parseInt(dashMonth, 10)]} / ${
                          dashYear === 'all' ? 'Todos os anos' : dashYear
                        }`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg text-xs font-semibold">
                    {[
                      { id: 'today' as const, label: 'Hoje' },
                      { id: '7d' as const, label: '7 dias' },
                      { id: 'month' as const, label: 'Mês' },
                      { id: 'all' as const, label: 'Tudo' },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setDashPreset(p.id);
                          if (p.id === 'all') {
                            setDashMonth('all');
                            setDashYear('all');
                          }
                        }}
                        className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                          dashPreset === p.id
                            ? 'bg-white text-stone-900 shadow-xs'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <select
                    value={dashMonth}
                    onChange={(e) => {
                      setDashMonth(e.target.value);
                      setDashPreset(
                        e.target.value === 'all' && dashYear === 'all' ? 'all' : 'custom'
                      );
                    }}
                    className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                  >
                    <option value="all">Todos os meses</option>
                    {MONTHS_PT.map((m, i) => (
                      <option key={m} value={i}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <select
                    value={dashYear}
                    onChange={(e) => {
                      setDashYear(e.target.value);
                      setDashPreset(
                        dashMonth === 'all' && e.target.value === 'all' ? 'all' : 'custom'
                      );
                    }}
                    className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg font-mono-num"
                  >
                    <option value="all">Todos os anos</option>
                    {availableYears.map((y) => (
                      <option key={y} value={String(y)}>
                        {y}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={adminDataLoading}
                    onClick={refreshAdminData}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${adminDataLoading ? 'animate-spin' : ''}`}
                    />
                    Atualizar
                  </button>
                </div>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                {[
                  {
                    label: 'Faturamento',
                    val: formatCurrency(dashMetrics.revenue),
                    cls: 'text-stone-900',
                  },
                  {
                    label: 'Lucro Bruto',
                    val: formatCurrency(dashMetrics.profit),
                    cls: 'text-emerald-700',
                  },
                  {
                    label: 'Despesas Caixa',
                    val: formatCurrency(dashMetrics.expensesTotal),
                    cls: dashMetrics.expensesTotal > 0 ? 'text-red-600' : 'text-stone-900',
                  },
                  {
                    label: 'Lucro Líquido Real',
                    val: formatCurrency(dashMetrics.netProfit),
                    cls: dashMetrics.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600',
                  },
                  {
                    label: 'Vendas Concluídas',
                    val: String(dashMetrics.salesCount),
                    cls: 'text-stone-900',
                  },
                  {
                    label: 'Ticket Médio',
                    val: formatCurrency(dashMetrics.ticket),
                    cls: 'text-stone-900',
                  },
                  {
                    label: 'Estoque Baixo',
                    val: String(dashMetrics.lowStockCount),
                    cls: dashMetrics.lowStockCount > 0 ? 'text-amber-600' : 'text-stone-900',
                  },
                  {
                    label: 'Clientes Cadastrados',
                    val: String(dashMetrics.clientsCount),
                    cls: 'text-stone-900',
                  },
                  {
                    label: 'Fiado em Aberto',
                    val: formatCurrency(dashMetrics.fiadoOpen),
                    cls: 'text-sky-700',
                  },
                  {
                    label: 'Fiado Vencido',
                    val: formatCurrency(dashMetrics.fiadoOverdue),
                    cls: dashMetrics.fiadoOverdue > 0 ? 'text-red-600' : 'text-stone-900',
                  },
                ].map((k) => (
                  <div
                    key={k.label}
                    className="bg-white rounded-xl border border-stone-200 p-4 space-y-1"
                  >
                    <p className="text-xs text-stone-500 font-medium">{k.label}</p>
                    <p className={`font-mono-num text-xl font-bold ${k.cls}`}>{k.val}</p>
                  </div>
                ))}
              </div>

              {/* Payment Methods Breakdown Strip */}
              <div className="bg-white rounded-xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wider">
                    Entradas por Forma de Pagamento
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Resumo das vendas concluídas no período selecionado
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  {dashMetrics.paymentBreakdown.length === 0 ? (
                    <span className="text-xs text-stone-400">Sem entradas no período</span>
                  ) : (
                    dashMetrics.paymentBreakdown.map((pb) => (
                      <div key={pb.label} className="text-right">
                        <span className="text-[11px] text-stone-500 block">
                          {pb.label} ({pb.count}x)
                        </span>
                        <span className="font-mono-num text-sm font-bold text-stone-900">
                          {formatCurrency(pb.total)}
                        </span>
                      </div>
                    ))
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('finance')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    Abrir Caixa
                  </button>
                </div>
              </div>

              {/* Chart + Top 10 */}
              <div className="grid lg:grid-cols-2 gap-5">
                <div className="bg-white rounded-xl border border-stone-200 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-stone-900">
                      Faturamento vs. Lucro (Últimos 6 Meses)
                    </h3>
                    <div className="flex items-center gap-3 text-[11px] text-stone-500">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                        Faturamento
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                        Lucro
                      </span>
                    </div>
                  </div>
                  <div className="h-52 flex items-end gap-3 pt-4">
                    {(() => {
                      const maxVal = Math.max(
                        100,
                        ...dashMetrics.last6.map((m) => Math.max(m.revenue, m.profit))
                      );
                      return dashMetrics.last6.map((m) => {
                        const revH = Math.max(4, Math.round((m.revenue / maxVal) * 100));
                        const profH = Math.max(4, Math.round((m.profit / maxVal) * 100));
                        return (
                          <div
                            key={m.key}
                            className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
                          >
                            <div className="w-full flex items-end justify-center gap-1 h-40">
                              <div
                                title={`Faturamento: ${formatCurrency(m.revenue)}`}
                                className="w-3.5 sm:w-5 bg-amber-500 rounded-t transition-all"
                                style={{ height: `${revH}%` }}
                              />
                              <div
                                title={`Lucro: ${formatCurrency(m.profit)}`}
                                className="w-3.5 sm:w-5 bg-emerald-600 rounded-t transition-all"
                                style={{ height: `${profH}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-mono-num text-stone-500">
                              {m.label}
                            </span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-stone-200 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-stone-900">Top 10 Mais Vendidos</h3>
                  {dashMetrics.top10.length === 0 ? (
                    <p className="text-xs text-stone-400 py-8 text-center">
                      Nenhuma venda concluída ainda.
                    </p>
                  ) : (
                    <div className="divide-y divide-stone-100 text-xs">
                      {dashMetrics.top10.map(([name, qty], i) => (
                        <div key={name} className="py-2 flex items-center justify-between gap-2">
                          <span className="font-medium text-stone-800 truncate">
                            <span className="font-mono-num text-stone-400 mr-2">
                              {String(i + 1).padStart(2, '0')}.
                            </span>
                            {name}
                          </span>
                          <span className="font-mono-num font-bold text-stone-900 shrink-0">
                            {qty} un.
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Period Sales */}
              <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-stone-900">Vendas do Período</h3>
                  <span className="text-xs font-mono-num text-stone-500">
                    {dashMetrics.salesCount} venda(s)
                  </span>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-stone-100 text-xs">
                  {dashMetrics.salesOfPeriod.length === 0 ? (
                    <p className="py-8 text-center text-stone-400">
                      Nenhuma venda registrada neste período.
                    </p>
                  ) : (
                    dashMetrics.salesOfPeriod.map((o) => (
                      <div
                        key={o.docId}
                        onClick={() => {
                          openOrderDetail(o);
                          setActiveTab('orders');
                        }}
                        className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-stone-50 cursor-pointer"
                      >
                        <div>
                          <p className="font-mono-num font-bold text-stone-900">{o.orderId}</p>
                          <p className="text-[11px] text-stone-500">
                            {o.customerName} · {formatDate(o.createdAt)}
                          </p>
                        </div>
                        <div className="text-right font-mono-num">
                          <p className="font-bold text-stone-900">
                            {formatCurrency(o.finalizedValue || o.subtotal)}
                          </p>
                          <p className="text-[11px] text-emerald-700 font-semibold">
                            Lucro: {formatCurrency(o._profit)}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 1B. FINANCE & CASHFLOW */}
          {activeTab === 'finance' && (
            <FinanceTab
              orders={orders}
              paymentHistory={paymentHistory}
              expenses={expenses}
              onToast={onToast}
            />
          )}

          {/* 2. ORDERS */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-bold text-stone-900">Pedidos</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Buscar pedido ou cliente..."
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      className="pl-8 pr-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                  </div>
                  <select
                    value={orderFilter}
                    onChange={(e) => setOrderFilter(e.target.value as typeof orderFilter)}
                    className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                  >
                    <option value="all">Todos</option>
                    <option value="pending">Em andamento</option>
                    <option value="concluded">Concluídos / Entregues</option>
                    <option value="cancelled">Cancelados</option>
                    <option value="fiado">Fiado / Parcelado</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      exportToCsv(
                        `pedidos-${new Date().toISOString().slice(0, 10)}.csv`,
                        ['Pedido', 'Data', 'Cliente', 'WhatsApp', 'Pagamento', 'Status', 'Valor (R$)', 'Custo (R$)', 'Lucro (R$)'],
                        filteredOrders.map((o) => {
                          const val = Number(o.finalizedValue ?? o.subtotal) || 0;
                          const cost = (o.products || []).reduce(
                            (a, p) => a + (Number(p.costPrice) || 0) * (Number(p.quantity) || 0),
                            0
                          );
                          return [
                            o.orderId,
                            formatDate(o.createdAt),
                            o.customerName,
                            o.customerWhatsapp || '',
                            (o.paymentType || '').toUpperCase(),
                            o.status,
                            val.toFixed(2),
                            cost.toFixed(2),
                            (val - cost).toFixed(2),
                          ];
                        })
                      );
                      onToast('Pedidos exportados para CSV!', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar CSV
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500 uppercase">
                      <th className="py-2.5 px-3">Pedido</th>
                      <th className="py-2.5 px-3">Cliente</th>
                      <th className="py-2.5 px-3">Data</th>
                      <th className="py-2.5 px-3 text-right">Valor</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-xs">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-stone-400">
                          Nenhum pedido encontrado.
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((o) => (
                        <tr key={o.docId} className="hover:bg-stone-50/70">
                          <td className="py-2.5 px-3 font-mono-num font-bold text-stone-900">
                            {o.orderId}
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-stone-900">{o.customerName}</p>
                            <p className="text-[11px] text-stone-400 font-mono-num">
                              {o.customerWhatsapp}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-stone-500">
                            {formatDate(o.createdAt)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-bold">
                            {formatCurrency(o.finalizedValue || o.subtotal)}
                          </td>
                          <td className="py-2.5 px-3 font-semibold">{o.status}</td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openOrderDetail(o)}
                                className="px-2.5 py-1 rounded bg-stone-900 text-white text-[11px] font-semibold hover:bg-stone-800"
                              >
                                Abrir
                              </button>
                              {(o.status === 'Concluído' ||
                                o.status === 'Entregue' ||
                                o.status === 'Cancelado') && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteOrder(o)}
                                  className="p-1.5 rounded text-red-500 hover:bg-red-50"
                                  title="Excluir"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. PRODUCTS */}
          {activeTab === 'products' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-bold text-stone-900">Produtos</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Buscar produto..."
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setCatModalOpen(true)}
                    className="px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    Categorias ({categories.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProd(null);
                      setProdModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
                  >
                    <Plus className="w-4 h-4" />
                    Novo Produto
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500 uppercase">
                      <th className="py-2.5 px-3">Produto</th>
                      <th className="py-2.5 px-3 text-right">Custo</th>
                      <th className="py-2.5 px-3 text-right">Preço Normal</th>
                      <th className="py-2.5 px-3 text-right">Promo</th>
                      <th className="py-2.5 px-3 text-center">Estoque</th>
                      <th className="py-2.5 px-3 text-center">Vitrine</th>
                      <th className="py-2.5 px-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-xs">
                    {filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-stone-400">
                          Nenhum produto cadastrado.
                        </td>
                      </tr>
                    ) : (
                      filteredProducts.map((p) => {
                        const visible = p.visible !== false;
                        return (
                          <tr key={p.id} className={!visible ? 'opacity-60' : ''}>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2.5">
                                <SmartImage
                                  src={p.imageUrl}
                                  version={p.updatedAt}
                                  alt={p.name}
                                  className="w-10 h-10 rounded-lg border border-stone-200 shrink-0"
                                  imgClassName="w-full h-full object-contain p-0.5"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-stone-900 truncate max-w-[200px]">
                                    {p.name}
                                  </p>
                                  <p className="text-[11px] text-stone-400 capitalize">
                                    {[p.category, p.flavor].filter(Boolean).join(' · ') || '—'}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num text-stone-500">
                              {formatCurrency((p.costPrice || 0) + (p.otherCosts || 0))}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                              {formatCurrency(p.price)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num">
                              {p.onSale && p.promoPrice ? (
                                <span className="font-bold text-red-600">
                                  {formatCurrency(p.promoPrice)} (-{p.discountPct}%)
                                </span>
                              ) : (
                                <span className="text-stone-300">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono-num font-bold">
                              <span
                                className={
                                  (p.stock ?? 0) <= (p.minimumStock ?? 5)
                                    ? 'text-red-600'
                                    : 'text-stone-900'
                                }
                              >
                                {p.stock ?? 0}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={async () => {
                                  await updateDoc(doc(db, 'products', p.id), {
                                    visible: !visible,
                                    updatedAt: new Date().toISOString(),
                                  });
                                  onToast(
                                    !visible ? 'Produto visível na loja.' : 'Produto ocultado.',
                                    'info'
                                  );
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold ${
                                  visible
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-stone-100 text-stone-500'
                                }`}
                              >
                                {visible ? (
                                  <>
                                    <Eye className="w-3 h-3" /> Visível
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="w-3 h-3" /> Oculto
                                  </>
                                )}
                              </button>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingProd(p);
                                    setProdModalOpen(true);
                                  }}
                                  className="p-1.5 rounded text-stone-600 hover:bg-stone-100"
                                  title="Editar"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!window.confirm(`Remover "${p.name}" do catálogo?`)) return;
                                    await updateDoc(doc(db, 'products', p.id), {
                                      active: false,
                                      updatedAt: new Date().toISOString(),
                                    });
                                    onToast('Produto removido.', 'info');
                                  }}
                                  className="p-1.5 rounded text-red-500 hover:bg-red-50"
                                  title="Excluir"
                                >
                                  <Trash2 className="w-4 h-4" />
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
            </div>
          )}

          {/* 4. REAL-TIME INVENTORY */}
          {activeTab === 'inventory' && (
            <InventoryTab
              products={products}
              movements={stockMovements}
              onToast={onToast}
            />
          )}

          {/* 5. PROMO PROFIT CALCULATOR */}
          {activeTab === 'promo-calc' && (
            <PromoCalculatorTab
              products={products}
              categories={categories}
              onToast={onToast}
            />
          )}

          {/* 6. SEASONAL BANNERS */}
          {activeTab === 'banners' && (
            <SeasonalBannersTab
              banners={seasonalBanners}
              categories={categories}
              settings={settings}
              onToast={onToast}
            />
          )}

          {/* 7. MANUAL SALE (POS) */}
          {activeTab === 'manual-sale' && (
            <div className="space-y-5 max-w-5xl">
              <h2 className="font-display text-2xl font-bold text-stone-900">
                Venda Manual (Balcão / WhatsApp)
              </h2>

              <div className="grid lg:grid-cols-2 gap-5 items-start">
                {/* Left: Products */}
                <div className="bg-white rounded-xl border border-stone-200 p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-stone-900">Itens da Venda</h3>
                    <button
                      type="button"
                      onClick={() =>
                        setMsItems([
                          ...msItems,
                          { productId: '', name: '', price: 0, costPrice: 0, quantity: 1 },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar Item
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {msItems.map((item, idx) => {
                      const prod = products.find((p) => p.id === item.productId);
                      return (
                        <div
                          key={idx}
                          className="p-2.5 rounded-lg border border-stone-200 bg-stone-50 flex flex-wrap items-center gap-2"
                        >
                          <select
                            value={item.productId}
                            onChange={(e) => {
                              const p = products.find((x) => x.id === e.target.value);
                              setMsItems((prev) =>
                                prev.map((row, rIdx) =>
                                  rIdx === idx
                                    ? p
                                      ? {
                                          productId: p.id,
                                          name: p.name,
                                          price: getEffectivePrice(p),
                                          costPrice: p.costPrice || 0,
                                          quantity: 1,
                                        }
                                      : {
                                          productId: '',
                                          name: '',
                                          price: 0,
                                          costPrice: 0,
                                          quantity: 1,
                                        }
                                    : row
                                )
                              );
                            }}
                            className="flex-1 min-w-[160px] px-2.5 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                          >
                            <option value="">Selecionar produto...</option>
                            {products
                              .filter((p) => p.active !== false)
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} — {formatCurrency(getEffectivePrice(p))} (Est:{' '}
                                  {p.stock ?? 0})
                                </option>
                              ))}
                          </select>

                          <div className="flex items-center border border-stone-200 bg-white rounded-lg">
                            <button
                              type="button"
                              onClick={() =>
                                setMsItems((prev) =>
                                  prev.map((row, rIdx) =>
                                    rIdx === idx
                                      ? { ...row, quantity: Math.max(1, row.quantity - 1) }
                                      : row
                                  )
                                )
                              }
                              className="px-2 py-1 text-xs font-bold"
                            >
                              −
                            </button>
                            <span className="px-2 text-xs font-mono-num font-bold">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (prod && item.quantity + 1 > (prod.stock ?? 0)) {
                                  onToast(`Estoque disponível: ${prod.stock ?? 0}`, 'warn');
                                  return;
                                }
                                setMsItems((prev) =>
                                  prev.map((row, rIdx) =>
                                    rIdx === idx ? { ...row, quantity: row.quantity + 1 } : row
                                  )
                                );
                              }}
                              className="px-2 py-1 text-xs font-bold"
                            >
                              +
                            </button>
                          </div>

                          <span className="font-mono-num font-bold text-xs min-w-[70px] text-right">
                            {formatCurrency(item.price * item.quantity)}
                          </span>

                          {msItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setMsItems((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                              }
                              className="text-red-500 p-1"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-stone-500">Subtotal produtos:</span>
                      <span className="font-mono-num font-bold">
                        {formatCurrency(msSubtotal)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-stone-500">Acréscimo / Juros (R$):</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={msInterest}
                        onChange={(e) => setMsInterest(e.target.value)}
                        className="w-24 px-2 py-1 text-right font-mono-num bg-white border border-stone-200 rounded"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-stone-500">Desconto (R$):</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={msDiscount}
                        onChange={(e) => setMsDiscount(e.target.value)}
                        className="w-24 px-2 py-1 text-right font-mono-num bg-white border border-stone-200 rounded"
                      />
                    </div>
                    <div className="flex justify-between pt-2 border-t border-stone-200 text-sm font-bold">
                      <span>Total Final:</span>
                      <span className="font-mono-num text-emerald-700">
                        {formatCurrency(msTotal)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right: Customer & Payment */}
                <div className="bg-white rounded-xl border border-stone-200 p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-stone-900">Cliente & Pagamento</h3>
                    {clients.length > 0 && (
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const c = clients.find((x) => x.uid === e.target.value);
                          if (c) {
                            setMsCustomerName(c.name || '');
                            setMsCustomerWa(maskPhoneValue(c.whatsapp || ''));
                            setMsCustomerEmail(c.email || '');
                          }
                        }}
                        className="px-2.5 py-1 text-[11px] border border-stone-200 rounded-lg bg-stone-50 max-w-[180px]"
                      >
                        <option value="">Preencher de cliente...</option>
                        {clients.map((c) => (
                          <option key={c.uid} value={c.uid}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <input
                      type="text"
                      placeholder="Nome do cliente *"
                      value={msCustomerName}
                      onChange={(e) => setMsCustomerName(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="tel"
                        placeholder="WhatsApp *"
                        value={msCustomerWa}
                        onChange={(e) => setMsCustomerWa(maskPhoneValue(e.target.value))}
                        className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
                      />
                      <input
                        type="email"
                        placeholder="E-mail (opcional)"
                        value={msCustomerEmail}
                        onChange={(e) => setMsCustomerEmail(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs font-semibold">
                    {[
                      { id: 'avista' as const, label: 'À Vista' },
                      { id: 'fiado' as const, label: 'Fiado' },
                      { id: 'parcelado' as const, label: 'Parcelado' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMsPayment(opt.id)}
                        className={`py-2.5 rounded-lg border ${
                          msPayment === opt.id
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-stone-50 text-stone-700 border-stone-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {(msPayment === 'fiado' || msPayment === 'parcelado') && (
                    <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 space-y-2.5 text-xs">
                      {msPayment === 'parcelado' && (
                        <div className="grid grid-cols-3 gap-2">
                          {[1, 2, 3].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => handleMsParcelasChange(n)}
                              className={`py-1.5 rounded border font-mono-num font-bold ${
                                msParcelas === n
                                  ? 'bg-sky-700 text-white border-sky-700'
                                  : 'bg-white text-sky-900 border-sky-200'
                              }`}
                            >
                              {n}x
                            </button>
                          ))}
                        </div>
                      )}
                      {Array.from(
                        { length: msPayment === 'fiado' ? 1 : msParcelas },
                        (_, i) => (
                          <div key={i} className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sky-900">
                              Parcela {i + 1} (
                              {formatCurrency(
                                msTotal / (msPayment === 'fiado' ? 1 : msParcelas)
                              )}
                              )
                            </span>
                            <input
                              type="date"
                              value={msDates[i] || ''}
                              onChange={(e) =>
                                setMsDates((prev) =>
                                  prev.map((d, dIdx) => (dIdx === i ? e.target.value : d))
                                )
                              }
                              className="px-2 py-1 rounded border border-sky-200 bg-white font-mono-num"
                            />
                          </div>
                        )
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setMsDelivery('pickup')}
                      className={`py-2 rounded-lg border ${
                        msDelivery === 'pickup'
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-stone-50 text-stone-700 border-stone-200'
                      }`}
                    >
                      Retirada
                    </button>
                    <button
                      type="button"
                      onClick={() => setMsDelivery('delivery')}
                      className={`py-2 rounded-lg border ${
                        msDelivery === 'delivery'
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-stone-50 text-stone-700 border-stone-200'
                      }`}
                    >
                      Entrega
                    </button>
                  </div>

                  {msDelivery === 'delivery' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Rua *"
                        value={msAddress.street}
                        onChange={(e) => setMsAddress({ ...msAddress, street: e.target.value })}
                        className="col-span-2 px-3 py-2 text-xs border border-stone-200 rounded-lg"
                      />
                      <input
                        type="text"
                        placeholder="Bairro *"
                        value={msAddress.neighborhood}
                        onChange={(e) =>
                          setMsAddress({ ...msAddress, neighborhood: e.target.value })
                        }
                        className="px-3 py-2 text-xs border border-stone-200 rounded-lg"
                      />
                      <input
                        type="text"
                        placeholder="Cidade *"
                        value={msAddress.city}
                        onChange={(e) => setMsAddress({ ...msAddress, city: e.target.value })}
                        className="px-3 py-2 text-xs border border-stone-200 rounded-lg"
                      />
                    </div>
                  )}

                  <textarea
                    rows={2}
                    placeholder="Observação (opcional)"
                    value={msNote}
                    onChange={(e) => setMsNote(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg resize-none"
                  />

                  <button
                    type="button"
                    disabled={msSaving}
                    onClick={handleMsSave}
                    className="w-full py-3 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50"
                  >
                    {msSaving ? 'Registrando...' : 'Registrar Venda e Atualizar Estoque'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 8. FIADO */}
          {activeTab === 'fiado' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-bold text-stone-900">
                  Fiado / Parcelado
                </h2>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    placeholder="Buscar cliente..."
                    value={fiadoSearch}
                    onChange={(e) => setFiadoSearch(e.target.value)}
                    className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                  />
                  <select
                    value={fiadoFilter}
                    onChange={(e) => setFiadoFilter(e.target.value as typeof fiadoFilter)}
                    className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                  >
                    <option value="open">Em Aberto</option>
                    <option value="overdue">Vencidos</option>
                    <option value="today">Vencem Hoje</option>
                    <option value="paid">Quitados</option>
                    <option value="all">Todos</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      exportToCsv(
                        `fiado-${new Date().toISOString().slice(0, 10)}.csv`,
                        ['Pedido', 'Data', 'Cliente', 'WhatsApp', 'Total (R$)', 'Pago (R$)', 'Em Aberto (R$)', 'Status'],
                        filteredFiado.map((o) => {
                          const total = Number(o.totalDebt ?? o.finalizedValue ?? o.subtotal) || 0;
                          const paid = Number(o.totalPaid) || 0;
                          const instRem = (o.installments || []).reduce(
                            (a, i) => a + Math.max(0, (Number(i.amount) || 0) - (Number(i.paidAmount) || 0)),
                            0
                          );
                          const rem = (o.installments || []).length > 0 ? instRem : Math.max(0, total - paid);
                          return [
                            o.orderId,
                            formatDate(o.createdAt),
                            o.customerName,
                            o.customerWhatsapp || '',
                            total.toFixed(2),
                            paid.toFixed(2),
                            rem.toFixed(2),
                            rem <= 0 ? 'Quitado' : 'Em Aberto',
                          ];
                        })
                      );
                      onToast('Relatório de Fiado exportado!', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar CSV
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white rounded-xl border border-stone-200 p-4">
                  <span className="text-xs text-stone-500 block">Total em Aberto</span>
                  <span className="font-mono-num text-xl font-bold text-sky-700">
                    {formatCurrency(dashMetrics.fiadoOpen)}
                  </span>
                </div>
                <div className="bg-white rounded-xl border border-stone-200 p-4">
                  <span className="text-xs text-stone-500 block">Total Vencido</span>
                  <span className="font-mono-num text-xl font-bold text-red-600">
                    {formatCurrency(dashMetrics.fiadoOverdue)}
                  </span>
                </div>
              </div>

              {debtorCustomers.length > 0 && (
                <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
                  <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between">
                    <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wider">
                      Resumo Consolidado por Cliente Devedor ({debtorCustomers.length})
                    </h3>
                    <span className="text-[11px] text-stone-400">
                      Clique para cobrar o saldo total no WhatsApp
                    </span>
                  </div>
                  <div className="divide-y divide-stone-100 max-h-52 overflow-y-auto text-xs">
                    {debtorCustomers.map((dc) => (
                      <div
                        key={`${dc.name}-${dc.whatsapp}`}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-stone-900">
                            {dc.name}{' '}
                            <span className="text-stone-400 font-normal font-mono-num">
                              ({dc.ordersCount} pedido{dc.ordersCount > 1 ? 's' : ''})
                            </span>
                          </p>
                          <p className="text-[11px] text-stone-500 font-mono-num">
                            {maskPhoneValue(dc.whatsapp) || 'Sem WhatsApp'}
                            {dc.overdueAmount > 0 && (
                              <span className="text-red-600 font-semibold ml-2">
                                · {formatCurrency(dc.overdueAmount)} vencido
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num font-bold text-sky-700">
                            {formatCurrency(dc.totalOwed)}
                          </span>
                          {dc.whatsapp && (
                            <button
                              type="button"
                              onClick={() => {
                                const msg = `Olá ${dc.name}! Tudo bem? Passando para lembrar do seu saldo em aberto conosco (${dc.orderIds.join(', ')}), no valor total de *${formatCurrency(dc.totalOwed)}*${dc.overdueAmount > 0 ? ` (sendo ${formatCurrency(dc.overdueAmount)} já vencido)` : ''}. Podemos confirmar a previsão de pagamento?`;
                                openWhatsAppLink(dc.whatsapp, msg);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700"
                            >
                              <MessageCircle className="w-3 h-3" />
                              Cobrar Total
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {filteredFiado.length === 0 ? (
                  <div className="bg-white rounded-xl border border-stone-200 p-10 text-center text-xs text-stone-400">
                    Nenhum registro encontrado neste filtro.
                  </div>
                ) : (
                  filteredFiado.map((o) => {
                    const insts = o.installments || [];
                    const allPaid = insts.every((i) => i.status === 'paid');
                    const remaining = insts.reduce(
                      (a, i) => a + (i.amount - (i.paidAmount || 0)),
                      0
                    );
                    const todayZero = new Date();
                    todayZero.setHours(0, 0, 0, 0);

                    return (
                      <div
                        key={o.docId}
                        className="bg-white rounded-xl border border-stone-200 overflow-hidden"
                      >
                        <div className="p-4 border-b border-stone-100 flex items-center justify-between gap-3">
                          <div>
                            <p className="font-bold text-sm text-stone-900">{o.customerName}</p>
                            <p className="text-[11px] font-mono-num text-stone-400">
                              {o.orderId} · {formatDate(o.createdAt)}
                            </p>
                          </div>
                          <div className="text-right">
                            {allPaid ? (
                              <span className="text-xs font-bold text-emerald-700">Quitado</span>
                            ) : (
                              <>
                                <p className="font-mono-num font-bold text-sm text-sky-700">
                                  {formatCurrency(remaining)}
                                </p>
                                <p className="text-[10px] text-stone-400">em aberto</p>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="divide-y divide-stone-100">
                          {insts.map((inst, idx) => {
                            const isPaid = inst.status === 'paid';
                            const isOverdue =
                              !isPaid &&
                              inst.dueDate &&
                              new Date(`${inst.dueDate}T12:00:00`) < todayZero;
                            return (
                              <div
                                key={idx}
                                className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                              >
                                <div>
                                  <span className="font-mono-num font-bold text-stone-900">
                                    Parcela {inst.number}: {formatCurrency(inst.amount)}
                                  </span>
                                  <span
                                    className={`block text-[11px] font-mono-num ${
                                      isPaid
                                        ? 'text-emerald-700'
                                        : isOverdue
                                        ? 'text-red-600 font-semibold'
                                        : 'text-stone-500'
                                    }`}
                                  >
                                    {isPaid
                                      ? `Pago em ${formatDate(inst.paidAt)}`
                                      : `Vence: ${formatDate(inst.dueDate)}${
                                          isOverdue ? ' (Vencida)' : ''
                                        }`}
                                  </span>
                                </div>
                                {!isPaid && (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPayModal({
                                          order: o,
                                          instIdx: idx,
                                          amount: (inst.amount - (inst.paidAmount || 0)).toFixed(2),
                                          note: '',
                                          notifyWa: true,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-stone-900 text-white text-[11px] font-semibold"
                                    >
                                      <DollarSign className="w-3 h-3" />
                                      Pagar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const nd = window.prompt(
                                          `Nova data (AAAA-MM-DD) para Parcela ${inst.number}:`,
                                          inst.dueDate || ''
                                        );
                                        if (!nd) return;
                                        const nextInsts = insts.map((it, itIdx) =>
                                          itIdx === idx ? { ...it, dueDate: nd } : it
                                        );
                                        await updateDoc(doc(db, 'orders', o.docId), {
                                          installments: nextInsts,
                                        });
                                        onToast('Vencimento atualizado.', 'success');
                                      }}
                                      className="p-1.5 rounded border border-stone-200 text-stone-600 hover:bg-stone-100"
                                      title="Editar vencimento"
                                    >
                                      <Calendar className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {!allPaid && (
                          <div className="p-3 bg-stone-50 border-t border-stone-100 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleQuitarTudo(o)}
                              className="flex-1 min-w-[120px] py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                            >
                              Quitar Tudo
                            </button>
                            {o.customerWhatsapp && (
                              <button
                                type="button"
                                onClick={() => {
                                  const pendingLines = insts
                                    .filter((i) => i.status !== 'paid')
                                    .map((i) => {
                                      const rem = Math.max(
                                        0,
                                        (Number(i.amount) || 0) - (Number(i.paidAmount) || 0)
                                      );
                                      return `• Parcela ${i.number}: ${formatCurrency(rem)} — venc. ${formatDate(i.dueDate)}`;
                                    });
                                  const msg = `Olá ${o.customerName}! Lembrete referente ao pedido *${o.orderId}*.\n\n*Em aberto:*\n${pendingLines.join('\n')}\n\n*Saldo restante:* ${formatCurrency(remaining)}\nQualquer dúvida estou à disposição!`;
                                  openWhatsAppLink(o.customerWhatsapp, msg);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                Cobrar no WhatsApp
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                openOrderDetail(o);
                                setActiveTab('orders');
                              }}
                              className="px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-700"
                            >
                              Ver Pedido
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* 9. PAYMENT HISTORY */}
          {activeTab === 'payment-history' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-bold text-stone-900">
                  Histórico de Pagamentos
                </h2>
                <div className="flex items-center gap-2 text-xs">
                  <input
                    type="date"
                    value={histFrom}
                    onChange={(e) => setHistFrom(e.target.value)}
                    className="px-3 py-2 bg-white border border-stone-200 rounded-lg font-mono-num"
                  />
                  <span className="text-stone-400">até</span>
                  <input
                    type="date"
                    value={histTo}
                    onChange={(e) => setHistTo(e.target.value)}
                    className="px-3 py-2 bg-white border border-stone-200 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="bg-white rounded-xl border border-stone-200 p-4">
                <span className="text-xs text-stone-500 block">Total Recebido no Período</span>
                <span className="font-mono-num text-2xl font-bold text-emerald-700">
                  {formatCurrency(totalPaymentsPeriod)}
                </span>
              </div>

              <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500 uppercase">
                      <th className="py-2.5 px-3">Data</th>
                      <th className="py-2.5 px-3">Cliente</th>
                      <th className="py-2.5 px-3">Pedido</th>
                      <th className="py-2.5 px-3">Observação</th>
                      <th className="py-2.5 px-3 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-xs">
                    {filteredPayments.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-stone-400">
                          Nenhum pagamento registrado no período.
                        </td>
                      </tr>
                    ) : (
                      filteredPayments.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 px-3 font-mono-num text-stone-500">
                            {formatDate(r.createdAt)}
                          </td>
                          <td className="py-2.5 px-3 font-semibold">{r.customerName}</td>
                          <td className="py-2.5 px-3 font-mono-num text-stone-500">
                            {r.orderId}
                          </td>
                          <td className="py-2.5 px-3 text-stone-600">{r.note}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-bold text-emerald-700">
                            {formatCurrency(r.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 10. CLIENTS */}
          {activeTab === 'clients' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-bold text-stone-900">Clientes</h2>
                <input
                  type="text"
                  placeholder="Buscar por nome, e-mail ou WhatsApp..."
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg w-full sm:w-64"
                />
              </div>

              <div className="bg-white rounded-xl border border-stone-200 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500 uppercase">
                      <th className="py-2.5 px-3">Nome</th>
                      <th className="py-2.5 px-3">E-mail</th>
                      <th className="py-2.5 px-3">WhatsApp</th>
                      <th className="py-2.5 px-3">Cadastro</th>
                      <th className="py-2.5 px-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-xs">
                    {filteredClients.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-stone-400">
                          Nenhum cliente encontrado.
                        </td>
                      </tr>
                    ) : (
                      filteredClients.map((c) => (
                        <tr key={c.uid}>
                          <td className="py-2.5 px-3 font-semibold text-stone-900">
                            {c.name || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-stone-600">{c.email || '—'}</td>
                          <td className="py-2.5 px-3 font-mono-num text-stone-600">
                            {maskPhoneValue(c.whatsapp || '') || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-stone-400">
                            {formatDate(c.createdAt)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedClient(c)}
                              className="px-2.5 py-1 rounded bg-stone-900 text-white text-[11px] font-semibold"
                            >
                              Histórico
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 11. SETTINGS */}
          {activeTab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="max-w-2xl space-y-5">
              <h2 className="font-display text-2xl font-bold text-stone-900">
                Configurações da Loja
              </h2>

              <div className="bg-white rounded-xl border border-stone-200 p-5 space-y-4">
                <h3 className="text-sm font-bold text-stone-900">Identidade & Contato</h3>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Nome da Loja
                  </label>
                  <input
                    type="text"
                    value={setForm.storeName}
                    onChange={(e) => setSetForm({ ...setForm, storeName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    WhatsApp da Loja (com DDI, ex: 5511999999999)
                  </label>
                  <input
                    type="tel"
                    value={setForm.whatsapp}
                    onChange={(e) => setSetForm({ ...setForm, whatsapp: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-stone-200 rounded-lg"
                  />
                </div>
                <ImageUploaderField
                  label="Logotipo da Loja"
                  value={setForm.logoUrl}
                  onChange={(url) => setSetForm({ ...setForm, logoUrl: url })}
                  maxDimension={400}
                  aspectHint="Quadrado 1:1"
                  onToast={onToast}
                />
              </div>

              <div className="bg-white rounded-xl border border-stone-200 p-5 space-y-4">
                <h3 className="text-sm font-bold text-stone-900">Paleta de Cores</h3>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      Cor Principal
                    </label>
                    <input
                      type="color"
                      value={setForm.colorPrimary}
                      onChange={(e) => setSetForm({ ...setForm, colorPrimary: e.target.value })}
                      className="w-full h-10 rounded-lg border border-stone-200 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      Cor Destaque
                    </label>
                    <input
                      type="color"
                      value={setForm.colorAccent}
                      onChange={(e) => setSetForm({ ...setForm, colorAccent: e.target.value })}
                      className="w-full h-10 rounded-lg border border-stone-200 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">
                      Fundo da Loja
                    </label>
                    <input
                      type="color"
                      value={setForm.colorBackground}
                      onChange={(e) =>
                        setSetForm({ ...setForm, colorBackground: e.target.value })
                      }
                      className="w-full h-10 rounded-lg border border-stone-200 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-stone-200 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-stone-900">Seção Hero Principal</h3>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={setForm.heroVisible}
                      onChange={(e) => setSetForm({ ...setForm, heroVisible: e.target.checked })}
                      className="accent-stone-900"
                    />
                    Exibir Hero
                  </label>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setForm.promoHideHero}
                    onChange={(e) => setSetForm({ ...setForm, promoHideHero: e.target.checked })}
                    className="accent-stone-900"
                  />
                  Ocultar Hero automaticamente quando houver Banner Sazonal ativo
                </label>
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder="Tag"
                    value={setForm.heroTag}
                    onChange={(e) => setSetForm({ ...setForm, heroTag: e.target.value })}
                    className="px-3 py-2 text-xs border border-stone-200 rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Texto do Botão"
                    value={setForm.heroBtnTxt}
                    onChange={(e) => setSetForm({ ...setForm, heroBtnTxt: e.target.value })}
                    className="px-3 py-2 text-xs border border-stone-200 rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Título Hero"
                    value={setForm.heroTitle}
                    onChange={(e) => setSetForm({ ...setForm, heroTitle: e.target.value })}
                    className="sm:col-span-2 px-3 py-2 text-xs border border-stone-200 rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Subtítulo Hero"
                    value={setForm.heroSub}
                    onChange={(e) => setSetForm({ ...setForm, heroSub: e.target.value })}
                    className="sm:col-span-2 px-3 py-2 text-xs border border-stone-200 rounded-lg"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="px-6 py-3 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50"
              >
                {savingSettings ? 'Salvando...' : 'Salvar Configurações'}
              </button>
            </form>
          )}
        </main>
      </div>

      {/* Product Modal */}
      <ProductModal
        isOpen={prodModalOpen}
        product={editingProd}
        categories={categories}
        onClose={() => setProdModalOpen(false)}
        onToast={onToast}
      />

      {/* Categories Manager Modal */}
      {catModalOpen && (
        <div
          onClick={() => setCatModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Gerenciar Categorias</h3>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="p-1 text-stone-400 hover:text-stone-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Nova categoria..."
                value={newCatInput}
                onChange={(e) => setNewCatInput(e.target.value)}
                className="flex-1 px-3 py-2 text-xs border border-stone-200 rounded-lg"
              />
              <button
                type="button"
                onClick={handleAddCategory}
                className="px-3.5 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold"
              >
                Adicionar
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-stone-100 text-xs">
              {categories.length === 0 ? (
                <p className="py-6 text-center text-stone-400">Nenhuma categoria cadastrada.</p>
              ) : (
                [...categories]
                  .sort((a, b) => a.localeCompare(b))
                  .map((c) => (
                    <div key={c} className="py-2.5 flex items-center justify-between capitalize">
                      <span className="font-medium text-stone-800">{c}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveCategory(c)}
                        className="text-red-500 hover:text-red-700 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div
          onClick={() => setSelectedOrder(null)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl"
          >
            <div className="sticky top-0 z-10 bg-white border-b border-stone-200 px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base">
                  Pedido {selectedOrder.orderId}
                </h3>
                <p className="text-[11px] text-stone-400 font-mono-num">
                  {formatDate(selectedOrder.createdAt)} · {selectedOrder.paymentType.toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs">
              {/* Status Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-stone-50 border border-stone-200">
                <div>
                  <p className="font-semibold text-stone-900">{selectedOrder.customerName}</p>
                  <p className="text-stone-500 font-mono-num">
                    {maskPhoneValue(selectedOrder.customerWhatsapp || '')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={orderStatusEdit}
                    onChange={(e) => setOrderStatusEdit(e.target.value as OrderStatus)}
                    className="px-3 py-1.5 bg-white border border-stone-200 rounded-lg font-semibold"
                  >
                    <option value="Novo">Novo</option>
                    <option value="Pago">Pago</option>
                    <option value="Em Separação">Em Separação</option>
                    <option value="Em Envio">Em Envio</option>
                    <option value="Entregue">Entregue</option>
                    <option value="Concluído">Concluído</option>
                    <option value="Cancelado">Cancelado</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleSaveOrderStatus}
                    className="px-3 py-1.5 rounded-lg bg-stone-900 text-white font-semibold"
                  >
                    Salvar Status
                  </button>
                </div>
              </div>

              {selectedOrder.deliveryType === 'delivery' && selectedOrder.address?.street && (
                <div className="p-3 rounded-xl border border-stone-200 space-y-1">
                  <span className="font-semibold text-stone-500 uppercase text-[10px]">
                    Endereço de Entrega
                  </span>
                  <p className="font-medium text-stone-900">
                    {[
                      selectedOrder.address.street,
                      selectedOrder.address.number,
                      selectedOrder.address.neighborhood,
                      selectedOrder.address.city,
                      selectedOrder.address.state,
                      selectedOrder.address.cep,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>
              )}

              {/* Separation Checklist (Fixed: single clean controlled state) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-stone-900">Checklist de Separação</span>
                  <span className="font-mono-num text-stone-500">
                    {Object.values(checklistState).filter(Boolean).length}/
                    {selectedOrder.products.length} separado(s)
                  </span>
                </div>
                <div className="space-y-1.5">
                  {selectedOrder.products.map((p, idx) => {
                    const checked = Boolean(checklistState[idx]);
                    return (
                      <label
                        key={idx}
                        className={`flex items-center gap-3 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-emerald-50 border-emerald-200'
                            : 'bg-stone-50 border-stone-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setChecklistState((prev) => ({
                              ...prev,
                              [idx]: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 accent-emerald-600"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-stone-900 truncate">{p.name}</p>
                          <p className="text-stone-500 font-mono-num">
                            Qtd: {p.quantity} un. × {formatCurrency(p.price)}
                          </p>
                        </div>
                        <span className="font-mono-num font-bold text-stone-900">
                          {formatCurrency(p.price * p.quantity)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Tracking */}
              <div className="p-3.5 rounded-xl border border-stone-200 space-y-2.5">
                <p className="font-bold text-stone-900 inline-flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-sky-600" />
                  Rastreamento
                </p>
                <div className="grid sm:grid-cols-3 gap-2">
                  <select
                    value={trackingType}
                    onChange={(e) =>
                      setTrackingType(e.target.value as 'correios' | 'link')
                    }
                    className="px-2.5 py-2 border border-stone-200 rounded-lg bg-white"
                  >
                    <option value="correios">Correios</option>
                    <option value="link">Link Externo</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Código de rastreio"
                    value={trackingCode}
                    onChange={(e) => setTrackingCode(e.target.value)}
                    className="sm:col-span-2 px-3 py-2 border border-stone-200 rounded-lg font-mono-num"
                  />
                </div>
                {trackingType === 'link' && (
                  <input
                    type="url"
                    placeholder="URL de rastreamento"
                    value={trackingLink}
                    onChange={(e) => setTrackingLink(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                  />
                )}
                <button
                  type="button"
                  onClick={handleSaveTracking}
                  className="px-4 py-2 rounded-lg bg-stone-900 text-white font-semibold"
                >
                  Salvar Rastreio
                </button>
              </div>

              {/* Finalize Value & Profit Summary */}
              {selectedOrder.status !== 'Concluído' &&
                selectedOrder.status !== 'Cancelado' &&
                selectedOrder.paymentType !== 'fiado' &&
                selectedOrder.paymentType !== 'parcelado' && (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
                    <p className="font-bold text-emerald-900">Concluir Venda & Conferir Lucro</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-emerald-800 mb-1">
                          Valor Final Recebido (R$)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={finalizeVal}
                          onChange={(e) => setFinalizeVal(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-lg font-mono-num font-bold"
                        />
                      </div>
                      <div className="flex flex-col justify-end font-mono-num">
                        {(() => {
                          const cost = selectedOrder.products.reduce(
                            (a, p) => a + (p.costPrice || 0) * p.quantity,
                            0
                          );
                          const prof = (parseFloat(finalizeVal) || 0) - cost;
                          return (
                            <>
                              <span className="text-[11px] text-emerald-800">
                                Custo: {formatCurrency(cost)}
                              </span>
                              <span className="font-bold text-emerald-900 text-sm">
                                Lucro: {formatCurrency(prof)}
                              </span>
                            </>
                          );
                        })()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleFinalizeOrder}
                      className="w-full py-2.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 inline-flex items-center justify-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      Marcar como Concluído
                    </button>
                  </div>
                )}

              {/* Actions Footer */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100">
                {selectedOrder.customerWhatsapp && (
                  <button
                    type="button"
                    onClick={() =>
                      openWhatsAppLink(
                        selectedOrder.customerWhatsapp,
                        `Olá ${selectedOrder.customerName}! Sobre o seu pedido *${selectedOrder.orderId}*...`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                  >
                    <MessageCircle className="w-4 h-4" />
                    WhatsApp
                  </button>
                )}

                {selectedOrder.deliveryType === 'delivery' && selectedOrder.address?.street && (
                  <button
                    type="button"
                    onClick={() => handlePrintShippingLabel(selectedOrder)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-200 text-stone-700 font-semibold hover:bg-stone-50"
                  >
                    <Printer className="w-4 h-4" />
                    Etiqueta
                  </button>
                )}

                {selectedOrder.paymentType !== 'fiado' &&
                  selectedOrder.paymentType !== 'parcelado' &&
                  selectedOrder.status !== 'Cancelado' &&
                  selectedOrder.status !== 'Concluído' && (
                    <button
                      type="button"
                      onClick={() => handleOpenConvertFiado(selectedOrder)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-200 bg-sky-50 text-sky-800 font-semibold"
                    >
                      <Handshake className="w-4 h-4" />
                      Converter p/ Fiado
                    </button>
                  )}

                {(selectedOrder.status === 'Concluído' ||
                  selectedOrder.status === 'Entregue') && (
                  <button
                    type="button"
                    onClick={async () => {
                      const reason = window.prompt('Motivo do estorno:');
                      if (!reason?.trim()) return;
                      await updateDoc(doc(db, 'orders', selectedOrder.docId), {
                        status: 'Cancelado',
                        cancelReason: reason.trim(),
                        cancelledAt: new Date().toISOString(),
                      });
                      onToast('Venda estornada.', 'info');
                      setSelectedOrder(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 text-red-600 font-semibold hover:bg-red-50 ml-auto"
                  >
                    <Undo2 className="w-4 h-4" />
                    Estornar
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pay Fiado Installment Modal */}
      {payModal && (
        <div
          onClick={() => setPayModal(null)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleRegisterInstallmentPayment}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl"
          >
            <h3 className="font-display font-bold text-base">
              Registrar Pagamento — Parcela {payModal.instIdx + 1}
            </h3>
            <p className="text-xs text-stone-500">
              Cliente: <strong className="text-stone-900">{payModal.order.customerName}</strong>
            </p>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Valor Recebido (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={payModal.amount}
                onChange={(e) => setPayModal({ ...payModal, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono-num font-bold border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Observação
              </label>
              <input
                type="text"
                placeholder="Ex: PIX / Dinheiro"
                value={payModal.note}
                onChange={(e) => setPayModal({ ...payModal, note: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={payModal.notifyWa}
                onChange={(e) => setPayModal({ ...payModal, notifyWa: e.target.checked })}
                className="accent-emerald-600"
              />
              Enviar comprovante no WhatsApp do cliente
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayModal(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold"
              >
                Confirmar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Convert to Fiado Modal */}
      {convertFiadoModal && (
        <div
          onClick={() => setConvertFiadoModal(null)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl text-xs"
          >
            <h3 className="font-display font-bold text-base">Converter para Fiado</h3>
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    const today = new Date();
                    const nextDates = Array.from({ length: n }, (_, i) => {
                      const d = new Date(today);
                      d.setMonth(d.getMonth() + i + 1);
                      return d.toISOString().slice(0, 10);
                    });
                    setConvertFiadoModal({
                      ...convertFiadoModal,
                      parcelas: n,
                      dates: nextDates,
                    });
                  }}
                  className={`py-2 rounded-lg border font-bold ${
                    convertFiadoModal.parcelas === n
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-stone-50 text-stone-700 border-stone-200'
                  }`}
                >
                  {n}x
                </button>
              ))}
            </div>
            <div className="space-y-2">
              {convertFiadoModal.dates.map((d, i) => (
                <div key={i} className="flex items-center justify-between gap-2">
                  <span>Parcela {i + 1}:</span>
                  <input
                    type="date"
                    value={d}
                    onChange={(e) =>
                      setConvertFiadoModal({
                        ...convertFiadoModal,
                        dates: convertFiadoModal.dates.map((dt, idx) =>
                          idx === i ? e.target.value : dt
                        ),
                      })
                    }
                    className="px-2 py-1 border border-stone-200 rounded font-mono-num"
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={handleConfirmConvertFiado}
              className="w-full py-2.5 rounded-lg bg-stone-900 text-white font-semibold"
            >
              Confirmar Conversão
            </button>
          </div>
        </div>
      )}

      {/* Client History Modal */}
      {selectedClient && (
        <div
          onClick={() => setSelectedClient(null)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">{selectedClient.name}</h3>
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                className="p-1 text-stone-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-stone-50 space-y-1">
              <p>E-mail: {selectedClient.email}</p>
              <p>WhatsApp: {maskPhoneValue(selectedClient.whatsapp || '')}</p>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-stone-100">
              {orders
                .filter((o) => o.customerId === selectedClient.uid)
                .map((o) => (
                  <div key={o.docId} className="py-2 flex items-center justify-between">
                    <div>
                      <p className="font-mono-num font-bold">{o.orderId}</p>
                      <p className="text-stone-400">{formatDate(o.createdAt)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono-num font-bold">
                        {formatCurrency(o.finalizedValue || o.subtotal)}
                      </p>
                      <p className="text-stone-500">{o.status}</p>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Hidden Printable Shipping Label */}
      {printLabelOrder && (
        <div id="print-shipping-label" className="hidden">
          <div className="border-2 border-stone-900 rounded-xl p-6 max-w-sm w-full font-sans text-stone-900">
            <div className="text-center border-b-2 border-stone-900 pb-3 mb-4">
              <p className="text-[11px] font-bold uppercase tracking-widest">
                {settings.storeName} — Etiqueta de Envio
              </p>
              <p className="text-[10px] text-stone-500">Emitida em {formatDate(new Date().toISOString())}</p>
            </div>
            <div className="mb-4">
              <p className="text-[10px] font-bold uppercase text-stone-500">Destinatário</p>
              <p className="text-base font-bold">{printLabelOrder.customerName}</p>
              <p className="text-xs">{maskPhoneValue(printLabelOrder.customerWhatsapp || '')}</p>
            </div>
            <div className="bg-stone-50 p-3 rounded-lg border border-stone-200 mb-4 text-xs">
              <p className="font-semibold">
                {printLabelOrder.address?.street}, {printLabelOrder.address?.number}
              </p>
              <p>{printLabelOrder.address?.neighborhood}</p>
              <p>
                {printLabelOrder.address?.city} — {printLabelOrder.address?.state}
              </p>
              <p className="font-mono-num font-bold">CEP: {printLabelOrder.address?.cep}</p>
            </div>
            <div className="flex items-center justify-between text-xs pt-2 border-t border-dashed border-stone-300">
              <span className="font-mono-num font-bold">{printLabelOrder.orderId}</span>
              <span className="font-mono-num font-bold">
                {formatCurrency(printLabelOrder.finalizedValue || printLabelOrder.subtotal)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
