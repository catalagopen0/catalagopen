import React, { useEffect, useMemo, useState } from 'react';
import {
  ShoppingBag,
  Search,
  User as UserIcon,
  LogOut,
  Package,
  ArrowLeft,
  Plus,
  Minus,
  Trash2,
  Truck,
  Store,
  CreditCard,
  QrCode,
  Banknote,
  Check,
  Copy,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  X,
  MessageCircle,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  updateEmail,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  runTransaction,
  increment,
} from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import {
  formatCurrency,
  formatDate,
  generateOrderId,
  getEffectivePrice,
  isBannerScheduledNow,
  isNewProduct,
  mapAuthError,
  maskPhoneValue,
  openWhatsAppLink,
  resolveImageUrl,
  hexToRgba,
} from '../../lib/utils';
import { recordStockMovements, useCustomerOrders } from '../../hooks/useRealtimeStore';
import { SmartImage } from '../SmartImage';
import {
  SeasonalAtmosphereOverlay,
  SeasonalHeaderOrnaments,
  resolveActiveSeasonalTheme,
} from './SeasonalDecorations';
import type {
  CartItem,
  CustomerProfile,
  DeliveryType,
  Order,
  PaymentType,
  Product,
  SeasonalBanner,
  StoreSettings,
} from '../../types/store';

type StoreTab = 'catalog' | 'product' | 'cart' | 'checkout' | 'orders' | 'profile' | 'auth';

interface StorefrontViewProps {
  products: Product[];
  categories: string[];
  settings: StoreSettings;
  seasonalBanners: SeasonalBanner[];
  catalogLoading: boolean;
  user: User | null;
  profile: CustomerProfile | null;
  setProfile: (p: CustomerProfile | null) => void;
  authReady: boolean;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warn') => void;
}

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  products,
  categories,
  settings,
  seasonalBanners,
  catalogLoading,
  user,
  profile,
  setProfile,
  authReady,
  isAdmin,
  onOpenAdmin,
  onToast,
}) => {
  const [tab, setTab] = useState<StoreTab>('catalog');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('default');
  const [maxPrice, setMaxPrice] = useState<number>(9999);
  const [bannerIdx, setBannerIdx] = useState(0);

  // Cart synced with localStorage and live Firestore products
  const [rawCart, setRawCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('tabacaria_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Live synced cart: always reflects latest product price/promo/stock from Firestore
  const cart = useMemo(() => {
    return rawCart
      .map((item) => {
        const live = products.find((p) => p.id === item.productId);
        if (!live || live.active === false || live.visible === false || (live.stock ?? 0) <= 0) {
          return null;
        }
        const effectivePrice = getEffectivePrice(live);
        const safeQty = Math.min(item.quantity, live.stock ?? 0);
        return {
          productId: live.id,
          name: live.name,
          price: effectivePrice,
          originalPrice: live.price,
          costPrice: live.costPrice || 0,
          quantity: Math.max(1, safeQty),
          imageUrl: live.imageUrl || '',
          _updatedAt: live.updatedAt,
          _maxStock: live.stock ?? 0,
        };
      })
      .filter(Boolean) as Array<CartItem & { _updatedAt?: string; _maxStock: number }>;
  }, [rawCart, products]);

  useEffect(() => {
    try {
      localStorage.setItem('tabacaria_cart', JSON.stringify(rawCart));
    } catch {
      // ignore storage quota errors
    }
  }, [rawCart]);

  const cartCount = cart.reduce((acc, i) => acc + i.quantity, 0);
  const cartTotal = cart.reduce((acc, i) => acc + i.price * i.quantity, 0);

  // Active scheduled seasonal banners (fallback to legacy settings promo banner if none created)
  const activeBanners = useMemo(() => {
    const scheduled = seasonalBanners.filter((b) => isBannerScheduledNow(b));
    if (scheduled.length > 0) return scheduled;
    if (settings.promoActive && (settings.promoBannerImg || settings.promoBannerTitle)) {
      return [
        {
          id: 'legacy-promo',
          title: settings.promoBannerTitle || 'Ofertas Especiais',
          subtitle: settings.promoBannerSub || '',
          tag: settings.promoBannerTag || 'Campanha Ativa',
          buttonText: settings.promoBannerBtn || 'Ver Promoções',
          imageUrl: settings.promoBannerImg || '',
          backgroundColor: '#161514',
          accentColor: settings.promoBannerColor || '#C59B27',
          textColor: '#FFFFFF',
          overlayOpacity: 55,
          align: 'center' as const,
          targetCategory: 'promo',
          preset: 'custom' as const,
          active: true,
          priority: 0,
        },
      ];
    }
    return [];
  }, [seasonalBanners, settings]);

  useEffect(() => {
    if (bannerIdx >= activeBanners.length) setBannerIdx(0);
  }, [activeBanners.length, bannerIdx]);

  // Auto-advance seasonal banners every 6s when multiple exist
  useEffect(() => {
    if (activeBanners.length <= 1) return;
    const timer = setInterval(() => {
      setBannerIdx((prev) => (prev + 1) % activeBanners.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [activeBanners.length]);

  const maxCatalogPrice = useMemo(() => {
    const prices = products.map((p) => p.price || 0);
    const highest = Math.max(500, ...prices);
    return Math.ceil(highest / 50) * 50;
  }, [products]);

  useEffect(() => {
    setMaxPrice(maxCatalogPrice);
  }, [maxCatalogPrice]);

  const visibleProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    let list = products.filter((p) => p.visible !== false && p.active !== false);

    if (q) {
      list = list.filter(
        (p) =>
          (p.name || '').toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.flavor || '').toLowerCase().includes(q)
      );
    }

    if (activeCategory === 'promo') {
      list = list.filter((p) => p.onSale);
    } else if (activeCategory !== 'all') {
      list = list.filter((p) => (p.category || '').toLowerCase() === activeCategory.toLowerCase());
    }

    list = list.filter((p) => getEffectivePrice(p) <= maxPrice);

    if (sortBy === 'price-asc') {
      list = [...list].sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
    } else if (sortBy === 'price-desc') {
      list = [...list].sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
    } else if (sortBy === 'name-asc') {
      list = [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } else if (sortBy === 'promo') {
      list = [...list].sort((a, b) => Number(b.onSale) - Number(a.onSale));
    }
    return list;
  }, [products, searchTerm, activeCategory, maxPrice, sortBy]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  // Cart Actions
  const addToCart = (p: Product) => {
    if ((p.stock ?? 0) <= 0 || p.visible === false || p.active === false) {
      onToast('Produto sem estoque no momento.', 'error');
      return;
    }
    const existing = rawCart.find((i) => i.productId === p.id);
    if (existing) {
      if (existing.quantity >= (p.stock ?? 0)) {
        onToast(`Limite de estoque disponível (${p.stock} un.).`, 'warn');
        return;
      }
      setRawCart((prev) =>
        prev.map((i) =>
          i.productId === p.id ? { ...i, quantity: i.quantity + 1 } : i
        )
      );
    } else {
      setRawCart((prev) => [
        ...prev,
        {
          productId: p.id,
          name: p.name,
          price: getEffectivePrice(p),
          costPrice: p.costPrice || 0,
          quantity: 1,
          imageUrl: p.imageUrl || '',
        },
      ]);
    }
    onToast(`"${p.name}" adicionado à sacola.`, 'success');
  };

  const updateCartQty = (productId: string, delta: number) => {
    const prod = products.find((p) => p.id === productId);
    setRawCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (prod && nextQty > (prod.stock ?? 0)) {
            onToast(`Estoque máximo disponível: ${prod.stock}`, 'warn');
            return item;
          }
          return { ...item, quantity: nextQty };
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const removeFromCart = (productId: string) => {
    setRawCart((prev) => prev.filter((i) => i.productId !== productId));
  };

  // Customer Orders
  const { orders: customerOrders, loading: ordersLoading } = useCustomerOrders(user?.uid);
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);

  // Checkout state
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('pickup');
  const [paymentType, setPaymentType] = useState<PaymentType>('pix');
  const [address, setAddress] = useState({
    cep: '',
    state: '',
    city: '',
    neighborhood: '',
    street: '',
    number: '',
  });
  const [orderNote, setOrderNote] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authReady) {
      onToast('Aguarde a verificação de login...', 'warn');
      return;
    }
    if (!user) {
      onToast('Faça login para concluir seu pedido.', 'warn');
      setTab('auth');
      return;
    }
    if (!cart.length) {
      onToast('Sua sacola está vazia.', 'warn');
      setTab('cart');
      return;
    }
    const cleanCustomerWa = (profile?.whatsapp || '').replace(/\D/g, '');
    if (cleanCustomerWa.length < 10) {
      onToast('Cadastre um WhatsApp válido no seu perfil antes de finalizar.', 'warn');
      setTab('profile');
      return;
    }
    if (deliveryType === 'delivery') {
      const required: Array<[keyof typeof address, string]> = [
        ['cep', 'CEP'],
        ['state', 'Estado'],
        ['city', 'Cidade'],
        ['neighborhood', 'Bairro'],
        ['street', 'Rua'],
        ['number', 'Número'],
      ];
      for (const [key, label] of required) {
        if (!address[key].trim()) {
          onToast(`Preencha o campo: ${label}.`, 'error');
          return;
        }
      }
    }

    const storeWa = (settings.whatsapp || '').replace(/\D/g, '');
    if (storeWa.length < 10) {
      onToast('WhatsApp da loja não configurado. Avise o administrador.', 'error');
      return;
    }

    const waWin = window.open('', '_blank');
    setSubmittingOrder(true);

    try {
      const orderId = generateOrderId();
      const itemsSnapshot = cart.map((c) => ({
        productId: c.productId,
        name: c.name,
        price: c.price,
        costPrice: c.costPrice,
        quantity: c.quantity,
        imageUrl: c.imageUrl,
      }));
      const totalValue = itemsSnapshot.reduce((acc, i) => acc + i.price * i.quantity, 0);

      const newOrder: Omit<Order, 'docId'> = {
        orderId,
        customerId: user.uid,
        customerName: profile?.name || user.displayName || user.email || 'Cliente',
        customerWhatsapp: cleanCustomerWa,
        customerEmail: user.email || '',
        products: itemsSnapshot,
        subtotal: totalValue,
        finalizedValue: totalValue,
        deliveryType,
        address: deliveryType === 'delivery' ? { ...address } : {},
        paymentType,
        note: orderNote.trim(),
        status: 'Novo',
        stockDeducted: true,
        createdAt: new Date().toISOString(),
      };

      const stockMovementsToLog: Array<{
        productId: string;
        productName: string;
        previousStock: number;
        delta: number;
        newStock: number;
        reason: 'venda_online';
        referenceId: string;
      }> = [];

      await runTransaction(db, async (tx) => {
        const prodRefs = itemsSnapshot.map((item) => doc(db, 'products', item.productId));
        const prodSnaps = await Promise.all(prodRefs.map((r) => tx.get(r)));

        for (let i = 0; i < itemsSnapshot.length; i++) {
          const snap = prodSnaps[i];
          const item = itemsSnapshot[i];
          if (!snap.exists()) {
            throw new Error(`Produto "${item.name}" não está mais disponível.`);
          }
          const data = snap.data();
          const currentStock = data.stock ?? 0;
          if (data.active === false || data.visible === false) {
            throw new Error(`Produto "${item.name}" foi pausado pelo lojista.`);
          }
          if (currentStock < item.quantity) {
            throw new Error(
              `Estoque insuficiente para "${item.name}". Restam apenas ${currentStock} un.`
            );
          }
          stockMovementsToLog.push({
            productId: item.productId,
            productName: item.name,
            previousStock: currentStock,
            delta: -item.quantity,
            newStock: currentStock - item.quantity,
            reason: 'venda_online',
            referenceId: orderId,
          });
        }

        for (let i = 0; i < itemsSnapshot.length; i++) {
          tx.update(prodRefs[i], {
            stock: increment(-itemsSnapshot[i].quantity),
            updatedAt: new Date().toISOString(),
          });
        }

        const orderRef = doc(collection(db, 'orders'));
        tx.set(orderRef, newOrder);
      });

      await recordStockMovements(stockMovementsToLog);

      setRawCart([]);
      setOrderNote('');

      const payLabels: Record<string, string> = {
        pix: 'PIX',
        cartao: 'Cartão',
        dinheiro: 'Dinheiro',
      };

      let msg = `Olá! Novo pedido *${orderId}*\n*Cliente:* ${newOrder.customerName}\n\n*Itens:*\n`;
      itemsSnapshot.forEach((i) => {
        msg += `• ${i.name} (${i.quantity}x) = ${formatCurrency(i.price * i.quantity)}\n`;
      });
      msg += `\n*Total:* ${formatCurrency(totalValue)}`;
      msg += `\n*Pagamento:* ${payLabels[paymentType] || paymentType}`;
      msg += `\n*Recebimento:* ${deliveryType === 'pickup' ? 'Retirada na loja' : 'Entrega'}`;
      if (deliveryType === 'delivery') {
        msg += `\n*Endereço:* ${address.street}, ${address.number} — ${address.neighborhood}, ${address.city}/${address.state} (CEP ${address.cep})`;
      }
      if (newOrder.note) {
        msg += `\n*Obs:* ${newOrder.note}`;
      }

      openWhatsAppLink(storeWa, msg, waWin);
      onToast(`Pedido ${orderId} confirmado e estoque reservado!`, 'success');
      setTab('orders');
    } catch (err) {
      if (waWin && !waWin.closed) waWin.close();
      onToast(err instanceof Error ? err.message : 'Erro ao registrar pedido.', 'error');
    } finally {
      setSubmittingOrder(false);
    }
  };

  // Auth form state
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authForm, setAuthForm] = useState({
    name: '',
    whatsapp: '',
    email: '',
    password: '',
  });
  const [authBusy, setAuthBusy] = useState(false);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    try {
      if (authMode === 'login') {
        await signInWithEmailAndPassword(auth, authForm.email.trim(), authForm.password);
        onToast('Bem-vindo(a) de volta!', 'success');
        setTab('catalog');
      } else {
        const cleanWa = authForm.whatsapp.replace(/\D/g, '');
        if (!authForm.name.trim()) throw new Error('Informe seu nome completo.');
        if (cleanWa.length < 10) throw new Error('Informe um WhatsApp válido com DDD.');
        const cred = await createUserWithEmailAndPassword(
          auth,
          authForm.email.trim(),
          authForm.password
        );
        const newProfile: CustomerProfile = {
          uid: cred.user.uid,
          name: authForm.name.trim(),
          whatsapp: cleanWa,
          email: authForm.email.trim(),
          role: 'customer',
          createdAt: new Date().toISOString(),
        };
        await setDoc(doc(db, 'users', cred.user.uid), newProfile);
        setProfile(newProfile);
        onToast('Conta criada com sucesso!', 'success');
        setTab('catalog');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      onToast(code ? mapAuthError(code) : (err as Error).message, 'error');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResetPassword = async () => {
    const targetEmail = authForm.email.trim() || window.prompt('Digite o e-mail da sua conta:') || '';
    if (!targetEmail) return;
    try {
      await sendPasswordResetEmail(auth, targetEmail);
      onToast('Link de redefinição enviado para seu e-mail.', 'info');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      onToast(mapAuthError(code), 'error');
    }
  };

  // Profile state
  const [profileForm, setProfileForm] = useState({
    name: '',
    whatsapp: '',
    email: '',
    currentPass: '',
    newPass: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (profile || user) {
      setProfileForm((prev) => ({
        ...prev,
        name: profile?.name || '',
        whatsapp: maskPhoneValue(profile?.whatsapp || ''),
        email: user?.email || profile?.email || '',
      }));
    }
  }, [profile, user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanWa = profileForm.whatsapp.replace(/\D/g, '');
    if (!profileForm.name.trim()) {
      onToast('Informe seu nome.', 'error');
      return;
    }
    if (cleanWa.length < 10) {
      onToast('Informe um WhatsApp válido.', 'error');
      return;
    }
    const wantsCredChange = profileForm.email.trim() !== user.email || Boolean(profileForm.newPass);
    if (wantsCredChange && !profileForm.currentPass) {
      onToast('Informe sua senha atual para alterar e-mail ou senha.', 'warn');
      return;
    }

    setSavingProfile(true);
    try {
      if (wantsCredChange && user.email) {
        const cred = EmailAuthProvider.credential(user.email, profileForm.currentPass);
        await reauthenticateWithCredential(user, cred);
        if (profileForm.email.trim() !== user.email) {
          await updateEmail(user, profileForm.email.trim());
        }
        if (profileForm.newPass) {
          await updatePassword(user, profileForm.newPass);
        }
      }
      await updateDoc(doc(db, 'users', user.uid), {
        name: profileForm.name.trim(),
        whatsapp: cleanWa,
        email: profileForm.email.trim(),
      });
      setProfile({
        uid: user.uid,
        name: profileForm.name.trim(),
        whatsapp: cleanWa,
        email: profileForm.email.trim(),
      });
      setProfileForm((p) => ({ ...p, currentPass: '', newPass: '' }));
      onToast('Perfil atualizado!', 'success');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      onToast(mapAuthError(code), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const repeatOrder = (o: Order) => {
    let added = 0;
    o.products.forEach((item) => {
      const live = products.find((p) => p.id === item.productId);
      if (live && (live.stock ?? 0) > 0 && live.visible !== false && live.active !== false) {
        addToCart(live);
        added++;
      }
    });
    if (added > 0) {
      setTab('cart');
    } else {
      onToast('Os itens deste pedido estão esgotados ou indisponíveis.', 'warn');
    }
  };

  const showHero =
    settings.heroVisible !== false &&
    !(settings.promoHideHero && activeBanners.length > 0);

  const currentBanner = activeBanners[bannerIdx] || null;
  const activeSiteTheme = resolveActiveSeasonalTheme(
    settings.seasonalTheme,
    currentBanner?.preset
  );
  const storeWaClean = (settings.whatsapp || '').replace(/\D/g, '');

  const ORDER_STEPS = ['Novo', 'Pago', 'Em Separação', 'Em Envio', 'Entregue'];

  return (
    <div
      className="min-h-screen flex flex-col relative"
      style={{
        backgroundColor: settings.colorBackground || '#FAF8F5',
        color: settings.colorPrimary || '#161514',
      }}
    >
      <SeasonalAtmosphereOverlay
        theme={activeSiteTheme}
        intensity={settings.seasonalIntensity || 'festive'}
      />

      {/* Top Bar — 3 clean zones */}
      <header
        className="sticky top-0 z-40 border-b border-stone-800/40 text-white backdrop-blur-md"
        style={{ backgroundColor: settings.colorPrimary || '#161514' }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setTab('catalog');
              setActiveCategory('all');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left group"
          >
            {settings.logoUrl ? (
              <SmartImage
                src={resolveImageUrl(settings.logoUrl, settings.updatedAt)}
                alt={settings.storeName}
                className="w-8 h-8 rounded-full border border-amber-500/40 bg-stone-900 shrink-0"
                imgClassName="w-full h-full object-cover"
              />
            ) : (
              <span
                className="w-8 h-8 rounded-full flex items-center justify-center text-stone-950 font-display font-bold text-sm shrink-0"
                style={{ backgroundColor: settings.colorAccent || '#C59B27' }}
              >
                {(settings.storeName || 'T').charAt(0)}
              </span>
            )}
            <span className="font-display font-semibold tracking-wide text-base sm:text-lg text-white truncate max-w-[160px] sm:max-w-[240px]">
              {settings.storeName || 'TABACARIA PREMIUM'}
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-300">
            <button
              type="button"
              onClick={() => {
                setTab('catalog');
                setActiveCategory('all');
              }}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
                tab === 'catalog' && activeCategory !== 'promo'
                  ? 'border-amber-400 text-white'
                  : 'border-transparent'
              }`}
            >
              Catálogo
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('catalog');
                setActiveCategory('promo');
              }}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
                tab === 'catalog' && activeCategory === 'promo'
                  ? 'border-amber-400 text-white'
                  : 'border-transparent'
              }`}
            >
              Promoções
            </button>
            {user && (
              <button
                type="button"
                onClick={() => setTab('orders')}
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
                  tab === 'orders' ? 'border-amber-400 text-white' : 'border-transparent'
                }`}
              >
                Meus Pedidos
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAdmin}
              className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 text-stone-400"
            >
              {isAdmin ? 'Painel Admin' : 'Gestão'}
            </button>
          </nav>

          {/* Zone 3: Primary Action (Bag + Account) */}
          <div className="flex items-center gap-3 shrink-0">
            {authReady && !user && (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setTab('auth');
                }}
                className="text-xs font-medium text-stone-200 hover:text-white px-3 py-2 rounded-lg border border-stone-700 hover:border-stone-500 transition-colors whitespace-nowrap shrink-0"
              >
                Entrar
              </button>
            )}

            {authReady && user && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTab('profile')}
                  className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-stone-200 hover:text-white px-2.5 py-1.5 rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
                >
                  <UserIcon className="w-3.5 h-3.5 text-amber-400" />
                  <span className="max-w-[100px] truncate">
                    {profile?.name?.split(' ')[0] || 'Conta'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('orders')}
                  className="md:hidden text-xs font-medium text-stone-200 hover:text-white px-2 py-1.5 rounded-lg hover:bg-white/10 whitespace-nowrap"
                >
                  Pedidos
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut(auth);
                    onToast('Você saiu da conta.', 'info');
                    setTab('catalog');
                  }}
                  title="Sair"
                  className="p-2 text-stone-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setTab('cart')}
              className="relative inline-flex items-center gap-2 px-3.5 py-2 rounded-lg font-semibold text-xs text-stone-950 transition-transform active:scale-95 whitespace-nowrap shrink-0"
              style={{ backgroundColor: settings.colorAccent || '#C59B27' }}
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden sm:inline">Sacola</span>
              {cartCount > 0 && (
                <span className="font-mono-num bg-stone-950 text-white px-1.5 py-0.5 rounded-full text-[10px] leading-none">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
        <SeasonalHeaderOrnaments theme={activeSiteTheme} />
      </header>

      {/* Main Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* VIEW: CATALOG */}
        {tab === 'catalog' && (
          <div className="space-y-8">
            {/* Seasonal Promotional Banner Carousel */}
            {currentBanner && (() => {
              const bg = currentBanner.backgroundColor || '#161514';
              const hasImage = Boolean(currentBanner.imageUrl);
              const useSplit =
                hasImage &&
                (currentBanner.layout
                  ? currentBanner.layout === 'split'
                  : currentBanner.align !== 'center');
              const maxAlpha = Math.min(0.92, Math.max(0.25, (currentBanner.overlayOpacity ?? 60) / 100));

              return (
                <section
                  aria-label="Campanha Sazonal"
                  className={`relative rounded-2xl overflow-hidden border border-stone-200/80 shadow-sm ${
                    useSplit
                      ? 'grid md:grid-cols-12 min-h-[260px] sm:min-h-[320px]'
                      : 'min-h-[240px] sm:min-h-[300px] flex items-center'
                  }`}
                  style={{ backgroundColor: bg }}
                >
                  {useSplit ? (
                    <>
                      {/* Clear unobstructed image panel */}
                      <div className="order-1 md:order-2 md:col-span-7 relative min-h-[200px] sm:min-h-[240px] md:min-h-full overflow-hidden">
                        <img
                          src={resolveImageUrl(currentBanner.imageUrl, currentBanner.updatedAt)}
                          alt={currentBanner.title}
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover object-center"
                        />
                        {/* Subtle edge feather into text panel — leaves 90%+ of image completely bright */}
                        <div
                          className="hidden md:block absolute inset-y-0 left-0 w-24 pointer-events-none"
                          style={{
                            background: `linear-gradient(to right, ${bg} 0%, ${hexToRgba(bg, 0.5)} 40%, transparent 100%)`,
                          }}
                        />
                        <div
                          className="md:hidden absolute inset-x-0 bottom-0 h-12 pointer-events-none"
                          style={{
                            background: `linear-gradient(to top, ${bg} 0%, transparent 100%)`,
                          }}
                        />
                      </div>

                      {/* Crisp text panel */}
                      <div
                        className="order-2 md:order-1 md:col-span-5 relative z-10 px-6 sm:px-10 py-7 sm:py-10 flex flex-col justify-center items-start text-left"
                        style={{ color: currentBanner.textColor || '#FFFFFF' }}
                      >
                        {(currentBanner.tag || currentBanner.discountHighlight) && (
                          <div className="flex items-center gap-2 text-xs font-medium tracking-widest uppercase opacity-90 mb-2">
                            {currentBanner.tag && <span>{currentBanner.tag}</span>}
                            {currentBanner.tag && currentBanner.discountHighlight && (
                              <span aria-hidden="true">·</span>
                            )}
                            {currentBanner.discountHighlight && (
                              <span
                                className="font-mono-num font-bold"
                                style={{ color: currentBanner.accentColor || '#EAB308' }}
                              >
                                {currentBanner.discountHighlight}
                              </span>
                            )}
                          </div>
                        )}

                        <h2
                          className="font-display font-bold leading-tight mb-2.5"
                          style={{
                            fontSize: 'clamp(1.5rem, 2.7vw, 2.35rem)',
                            textWrap: 'balance',
                          }}
                        >
                          {currentBanner.title}
                        </h2>

                        {currentBanner.subtitle && (
                          <p className="text-xs sm:text-sm opacity-85 mb-5 leading-relaxed">
                            {currentBanner.subtitle}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveCategory(currentBanner.targetCategory || 'promo');
                              document
                                .getElementById('catalog-toolbar')
                                ?.scrollIntoView({ behavior: 'smooth' });
                            }}
                            className="px-5 py-2.5 rounded-lg font-semibold text-xs sm:text-sm text-stone-950 shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap"
                            style={{ backgroundColor: currentBanner.accentColor || '#C59B27' }}
                          >
                            {currentBanner.buttonText || 'Ver Ofertas'}
                          </button>
                          {(currentBanner.startDate || currentBanner.endDate) && (
                            <span className="text-xs opacity-75 font-mono-num">
                              {currentBanner.startDate ? `De ${formatDate(currentBanner.startDate)}` : ''}
                              {currentBanner.endDate ? ` até ${formatDate(currentBanner.endDate)}` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      {hasImage && (
                        <img
                          src={resolveImageUrl(currentBanner.imageUrl, currentBanner.updatedAt)}
                          alt={currentBanner.title}
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover object-center"
                        />
                      )}
                      {hasImage && (
                        <div
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            background:
                              currentBanner.align === 'center'
                                ? `linear-gradient(to top, ${hexToRgba(bg, maxAlpha)} 0%, ${hexToRgba(
                                    bg,
                                    maxAlpha * 0.65
                                  )} 55%, ${hexToRgba(bg, maxAlpha * 0.2)} 100%)`
                                : `linear-gradient(to right, ${hexToRgba(bg, Math.min(0.94, maxAlpha + 0.2))} 0%, ${hexToRgba(
                                    bg,
                                    maxAlpha * 0.85
                                  )} 38%, ${hexToRgba(bg, maxAlpha * 0.25)} 68%, rgba(0,0,0,0.04) 100%)`,
                          }}
                        />
                      )}

                      <div
                        className={`relative z-10 w-full px-6 sm:px-12 py-10 flex flex-col ${
                          currentBanner.align === 'center'
                            ? 'items-center text-center mx-auto max-w-2xl'
                            : 'items-start text-left max-w-2xl'
                        }`}
                        style={{ color: currentBanner.textColor || '#FFFFFF' }}
                      >
                        {(currentBanner.tag || currentBanner.discountHighlight) && (
                          <div
                            className="flex items-center gap-2 text-xs font-medium tracking-widest uppercase opacity-95 mb-2"
                            style={{ textShadow: hasImage ? '0 1px 8px rgba(0,0,0,0.6)' : undefined }}
                          >
                            {currentBanner.tag && <span>{currentBanner.tag}</span>}
                            {currentBanner.tag && currentBanner.discountHighlight && (
                              <span aria-hidden="true">·</span>
                            )}
                            {currentBanner.discountHighlight && (
                              <span className="font-mono-num font-bold">
                                {currentBanner.discountHighlight}
                              </span>
                            )}
                          </div>
                        )}

                        <h2
                          className="font-display font-bold leading-tight mb-2.5"
                          style={{
                            fontSize: 'clamp(1.75rem, 3.6vw, 3rem)',
                            textWrap: 'balance',
                            textShadow: hasImage ? '0 2px 16px rgba(0,0,0,0.65)' : undefined,
                          }}
                        >
                          {currentBanner.title}
                        </h2>

                        {currentBanner.subtitle && (
                          <p
                            className="text-sm sm:text-base opacity-90 mb-6 max-w-xl leading-relaxed"
                            style={{ textShadow: hasImage ? '0 1px 10px rgba(0,0,0,0.65)' : undefined }}
                          >
                            {currentBanner.subtitle}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveCategory(currentBanner.targetCategory || 'promo');
                              document
                                .getElementById('catalog-toolbar')
                                ?.scrollIntoView({ behavior: 'smooth' });
                            }}
                            className="px-5 py-2.5 rounded-lg font-semibold text-xs sm:text-sm text-stone-950 shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap"
                            style={{ backgroundColor: currentBanner.accentColor || '#C59B27' }}
                          >
                            {currentBanner.buttonText || 'Ver Ofertas'}
                          </button>
                          {(currentBanner.startDate || currentBanner.endDate) && (
                            <span className="text-xs opacity-75 font-mono-num">
                              {currentBanner.startDate ? `De ${formatDate(currentBanner.startDate)}` : ''}
                              {currentBanner.endDate ? ` até ${formatDate(currentBanner.endDate)}` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </>
                  )}

                  {activeBanners.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setBannerIdx(
                            (prev) => (prev - 1 + activeBanners.length) % activeBanners.length
                          )
                        }
                        className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/45 text-white hover:bg-black/65 flex items-center justify-center transition-colors"
                        aria-label="Banner anterior"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setBannerIdx((prev) => (prev + 1) % activeBanners.length)
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/45 text-white hover:bg-black/65 flex items-center justify-center transition-colors"
                        aria-label="Próximo banner"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5">
                        {activeBanners.map((b, i) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setBannerIdx(i)}
                            aria-label={`Banner ${i + 1}`}
                            className={`h-1.5 rounded-full transition-all ${
                              i === bannerIdx ? 'w-6 bg-white' : 'w-2 bg-white/45'
                            }`}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </section>
              );
            })()}

            {/* Editorial Hero (when enabled) */}
            {showHero && (
              <section
                className="rounded-2xl px-6 sm:px-12 py-10 sm:py-14 text-white relative overflow-hidden"
                style={{
                  background: `linear-gradient(135deg, ${
                    settings.colorPrimary || '#161514'
                  } 0%, #2b231d 100%)`,
                }}
              >
                <div className="max-w-2xl space-y-3">
                  <p
                    className="text-xs font-semibold tracking-widest uppercase"
                    style={{ color: settings.colorAccent || '#C59B27' }}
                  >
                    {settings.heroTag || 'Curadoria Exclusiva'}
                  </p>
                  <h1
                    className="font-display font-bold leading-tight text-white"
                    style={{
                      fontSize: 'clamp(1.85rem, 3.8vw, 3.25rem)',
                      textWrap: 'balance',
                    }}
                  >
                    {settings.heroTitle || 'Produtos Selecionados'}
                  </h1>
                  <p className="text-sm sm:text-base text-stone-300 leading-relaxed max-w-xl">
                    {settings.heroSub}
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        document
                          .getElementById('catalog-toolbar')
                          ?.scrollIntoView({ behavior: 'smooth' })
                      }
                      className="px-5 py-2.5 rounded-lg font-semibold text-xs sm:text-sm text-stone-950 transition-opacity hover:opacity-90 whitespace-nowrap"
                      style={{ backgroundColor: settings.colorAccent || '#C59B27' }}
                    >
                      {settings.heroBtnTxt || 'Explorar Catálogo'}
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Filter & Search Toolbar */}
            <section id="catalog-toolbar" className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-stone-200">
                {/* Category Filter Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-thin">
                  <button
                    type="button"
                    onClick={() => setActiveCategory('all')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      activeCategory === 'all'
                        ? 'bg-stone-900 text-white'
                        : 'bg-white border border-stone-200 text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveCategory('promo')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors inline-flex items-center gap-1.5 ${
                      activeCategory === 'promo'
                        ? 'bg-red-600 text-white'
                        : 'bg-white border border-stone-200 text-stone-700 hover:border-red-300'
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5" />
                    Promoções
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCategory(cat)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold capitalize whitespace-nowrap shrink-0 transition-colors ${
                        activeCategory === cat
                          ? 'bg-stone-900 text-white'
                          : 'bg-white border border-stone-200 text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {/* Search + Sort + Price */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[200px] sm:w-56">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Buscar produto ou sabor..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-amber-600"
                    />
                  </div>

                  <div className="flex items-center gap-2 bg-white border border-stone-200 rounded-lg px-3 py-1.5">
                    <span className="text-[11px] text-stone-500 whitespace-nowrap font-mono-num">
                      Até {formatCurrency(maxPrice)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={maxCatalogPrice}
                      step={5}
                      value={maxPrice}
                      onChange={(e) => setMaxPrice(Number(e.target.value))}
                      className="w-20 accent-amber-600 cursor-pointer"
                    />
                  </div>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg text-stone-700 focus:outline-none focus:border-amber-600"
                  >
                    <option value="default">Ordenar: Padrão</option>
                    <option value="price-asc">Menor Preço</option>
                    <option value="price-desc">Maior Preço</option>
                    <option value="name-asc">Nome A–Z</option>
                    <option value="promo">Em Promoção</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-stone-500">
                <span className="font-mono-num">
                  {visibleProducts.length}{' '}
                  {visibleProducts.length === 1 ? 'produto disponível' : 'produtos disponíveis'}
                </span>
                {(searchTerm || activeCategory !== 'all' || maxPrice < maxCatalogPrice) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setActiveCategory('all');
                      setSortBy('default');
                      setMaxPrice(maxCatalogPrice);
                    }}
                    className="text-amber-700 hover:underline font-medium"
                  >
                    Limpar filtros
                  </button>
                )}
              </div>

              {/* Product Grid */}
              {catalogLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="bg-white rounded-xl border border-stone-200 overflow-hidden"
                    >
                      <div className="aspect-[4/3] bg-stone-100 animate-pulse" />
                      <div className="p-4 space-y-2.5">
                        <div className="h-3 w-1/3 bg-stone-200 rounded animate-pulse" />
                        <div className="h-4 w-3/4 bg-stone-200 rounded animate-pulse" />
                        <div className="h-5 w-1/2 bg-stone-200 rounded animate-pulse" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : visibleProducts.length === 0 ? (
                <div className="bg-white rounded-2xl border border-stone-200 py-14 px-6 text-center space-y-3">
                  <Package className="w-10 h-10 text-stone-300 mx-auto" />
                  <p className="text-sm font-medium text-stone-700">
                    Nenhum produto corresponde aos filtros atuais.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setActiveCategory('all');
                      setMaxPrice(maxCatalogPrice);
                    }}
                    className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
                  >
                    Ver todos os produtos
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {visibleProducts.map((p) => {
                    const outOfStock = (p.stock ?? 0) <= 0;
                    const lowStock = !outOfStock && (p.stock ?? 0) <= (p.minimumStock || 5);
                    const effPrice = getEffectivePrice(p);

                    // Single non-overlapping corner marker
                    let cornerMarker: { label: string; cls: string } | null = null;
                    if (outOfStock) {
                      cornerMarker = { label: 'Esgotado', cls: 'bg-stone-900 text-white' };
                    } else if (p.onSale && p.discountPct > 0) {
                      cornerMarker = {
                        label: `-${Math.round(p.discountPct)}%`,
                        cls: 'bg-red-600 text-white',
                      };
                    } else if (lowStock) {
                      cornerMarker = {
                        label: `Restam ${p.stock}`,
                        cls: 'bg-amber-600 text-white',
                      };
                    } else if (isNewProduct(p.createdAt)) {
                      cornerMarker = { label: 'Novo', cls: 'bg-stone-800 text-amber-300' };
                    }

                    return (
                      <article
                        key={p.id}
                        onClick={() => {
                          setSelectedProductId(p.id);
                          setTab('product');
                        }}
                        className="group bg-white rounded-xl border border-stone-200/90 overflow-hidden flex flex-col cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                      >
                        <div className="relative aspect-[4/3] bg-stone-100 overflow-hidden">
                          <SmartImage
                            src={p.imageUrl}
                            version={p.updatedAt}
                            alt={p.name}
                            fallbackLabel={p.name}
                            className="w-full h-full"
                            imgClassName="w-full h-full object-contain p-3 transition-transform duration-300 group-hover:scale-105"
                          />
                          {cornerMarker && (
                            <span
                              className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded text-[11px] font-semibold font-mono-num shadow-sm ${cornerMarker.cls}`}
                            >
                              {cornerMarker.label}
                            </span>
                          )}
                        </div>

                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div className="space-y-1">
                            {(p.category || p.flavor) && (
                              <p className="text-[11px] text-stone-500 truncate capitalize">
                                {[p.category, p.flavor].filter(Boolean).join(' · ')}
                              </p>
                            )}
                            <h3 className="text-sm font-semibold text-stone-900 line-clamp-2 leading-snug">
                              {p.name}
                            </h3>
                          </div>

                          <div className="flex items-end justify-between gap-2 pt-2 border-t border-stone-100">
                            <div>
                              {p.onSale && p.promoPrice ? (
                                <div className="flex flex-col">
                                  <span className="text-[11px] text-stone-400 line-through font-mono-num">
                                    {formatCurrency(p.price)}
                                  </span>
                                  <span className="text-base font-bold text-red-600 font-mono-num">
                                    {formatCurrency(effPrice)}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-base font-bold text-stone-900 font-mono-num">
                                  {formatCurrency(effPrice)}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={(e) => {
                                e.stopPropagation();
                                addToCart(p);
                              }}
                              className="px-3 py-2 rounded-lg text-xs font-semibold text-stone-950 transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                              style={{ backgroundColor: settings.colorAccent || '#C59B27' }}
                            >
                              {outOfStock ? 'Indisponível' : 'Adicionar'}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* VIEW: PRODUCT DETAIL */}
        {tab === 'product' && selectedProduct && (
          <div className="max-w-5xl mx-auto space-y-6">
            <button
              type="button"
              onClick={() => setTab('catalog')}
              className="inline-flex items-center gap-2 text-xs font-semibold text-stone-600 hover:text-stone-900"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar ao catálogo
            </button>

            <div className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-8 grid md:grid-cols-2 gap-8 items-start">
              <div
                onClick={() =>
                  selectedProduct.imageUrl &&
                  setLightboxSrc(
                    resolveImageUrl(selectedProduct.imageUrl, selectedProduct.updatedAt)
                  )
                }
                className="relative aspect-square bg-stone-100 rounded-xl overflow-hidden cursor-zoom-in group"
              >
                <SmartImage
                  src={selectedProduct.imageUrl}
                  version={selectedProduct.updatedAt}
                  alt={selectedProduct.name}
                  fallbackLabel={selectedProduct.name}
                  className="w-full h-full"
                  imgClassName="w-full h-full object-contain p-6"
                  eager
                />
                {selectedProduct.imageUrl && (
                  <span className="absolute bottom-3 right-3 bg-white/90 text-stone-700 px-2.5 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 shadow-sm">
                    <ZoomIn className="w-3.5 h-3.5" />
                    Ampliar
                  </span>
                )}
              </div>

              <div className="space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-stone-500 capitalize">
                    {selectedProduct.category && <span>{selectedProduct.category}</span>}
                    {selectedProduct.category && selectedProduct.flavor && (
                      <span aria-hidden="true">·</span>
                    )}
                    {selectedProduct.flavor && <span>{selectedProduct.flavor}</span>}
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900">
                    {selectedProduct.name}
                  </h2>
                </div>

                <div className="pb-4 border-b border-stone-100">
                  {selectedProduct.onSale && selectedProduct.promoPrice ? (
                    <div className="flex items-baseline gap-3">
                      <span className="text-3xl font-bold text-red-600 font-mono-num">
                        {formatCurrency(selectedProduct.promoPrice)}
                      </span>
                      <span className="text-base text-stone-400 line-through font-mono-num">
                        {formatCurrency(selectedProduct.price)}
                      </span>
                      {selectedProduct.discountPct > 0 && (
                        <span className="text-xs font-bold text-red-600 font-mono-num">
                          -{Math.round(selectedProduct.discountPct)}% OFF
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-3xl font-bold text-stone-900 font-mono-num">
                      {formatCurrency(selectedProduct.price)}
                    </span>
                  )}
                </div>

                {selectedProduct.description && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
                      Descrição
                    </p>
                    <p className="text-sm text-stone-700 leading-relaxed">
                      {selectedProduct.description}
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-between py-3 px-4 rounded-xl bg-stone-50 border border-stone-200 text-xs">
                  <span className="text-stone-600 font-medium">Disponibilidade em tempo real</span>
                  <span
                    className={`font-semibold font-mono-num ${
                      (selectedProduct.stock ?? 0) > 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {(selectedProduct.stock ?? 0) > 0
                      ? `${selectedProduct.stock} un. em estoque`
                      : 'Esgotado'}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={(selectedProduct.stock ?? 0) <= 0}
                  onClick={() => addToCart(selectedProduct)}
                  className="w-full py-3.5 rounded-xl font-semibold text-sm text-stone-950 transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{ backgroundColor: settings.colorAccent || '#C59B27' }}
                >
                  {(selectedProduct.stock ?? 0) > 0
                    ? 'Adicionar à Sacola'
                    : 'Produto Esgotado'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: CART */}
        {tab === 'cart' && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setTab('catalog')}
                className="p-2 rounded-lg hover:bg-stone-200/60 text-stone-600"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="font-display text-2xl font-bold">Sua Sacola</h2>
            </div>

            {cart.length === 0 ? (
              <div className="bg-white rounded-2xl border border-stone-200 p-12 text-center space-y-4">
                <ShoppingBag className="w-10 h-10 text-stone-300 mx-auto" />
                <p className="text-sm font-medium text-stone-600">Sua sacola está vazia.</p>
                <button
                  type="button"
                  onClick={() => setTab('catalog')}
                  className="px-5 py-2.5 rounded-lg bg-stone-900 text-white text-xs font-semibold"
                >
                  Explorar Produtos
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-stone-200 divide-y divide-stone-100">
                  {cart.map((item) => (
                    <div key={item.productId} className="p-4 flex items-center gap-4">
                      <SmartImage
                        src={item.imageUrl}
                        version={item._updatedAt}
                        alt={item.name}
                        className="w-16 h-16 rounded-lg border border-stone-100 shrink-0"
                        imgClassName="w-full h-full object-contain p-1"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-stone-900 truncate">
                          {item.name}
                        </p>
                        <p className="text-xs text-stone-500 font-mono-num">
                          {formatCurrency(item.price)} / un. · Estoque: {item._maxStock}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center border border-stone-200 rounded-lg bg-stone-50">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.productId, -1)}
                            className="p-2 text-stone-600 hover:text-stone-900"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-bold font-mono-num">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.productId, 1)}
                            className="p-2 text-stone-600 hover:text-stone-900"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.productId)}
                          className="p-2 text-stone-400 hover:text-red-600"
                          aria-label="Remover item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-stone-600">Total do Pedido</span>
                    <span className="text-2xl font-bold font-mono-num text-stone-900">
                      {formatCurrency(cartTotal)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) {
                        onToast('Entre ou crie sua conta para finalizar o pedido.', 'info');
                        setTab('auth');
                      } else {
                        setTab('checkout');
                      }
                    }}
                    className="w-full py-3.5 rounded-xl font-semibold text-sm text-stone-950 transition-opacity hover:opacity-90"
                    style={{ backgroundColor: settings.colorAccent || '#C59B27' }}
                  >
                    Ir para Finalização
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* VIEW: CHECKOUT */}
        {tab === 'checkout' && (
          <div className="max-w-xl mx-auto space-y-5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setTab('cart')}
                className="p-2 rounded-lg hover:bg-stone-200/60 text-stone-600"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="font-display text-2xl font-bold">Finalizar Pedido</h2>
            </div>

            <form
              onSubmit={handleCheckoutSubmit}
              className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-center justify-between pb-4 border-b border-stone-100 text-xs">
                <div>
                  <p className="font-semibold text-stone-900">
                    {profile?.name || user?.email}
                  </p>
                  <p className="text-stone-500">
                    {maskPhoneValue(profile?.whatsapp || '') || 'Sem WhatsApp cadastrado'} ·{' '}
                    {user?.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('profile')}
                  className="text-amber-700 font-semibold hover:underline"
                >
                  Editar perfil
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-stone-700">Forma de Recebimento</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDeliveryType('pickup')}
                    className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl border text-xs font-semibold transition-colors ${
                      deliveryType === 'pickup'
                        ? 'border-stone-900 bg-stone-900 text-white'
                        : 'border-stone-200 bg-stone-50 text-stone-700'
                    }`}
                  >
                    <Store className="w-4 h-4" />
                    Retirada na Loja
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryType('delivery')}
                    className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl border text-xs font-semibold transition-colors ${
                      deliveryType === 'delivery'
                        ? 'border-stone-900 bg-stone-900 text-white'
                        : 'border-stone-200 bg-stone-50 text-stone-700'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                    Entrega
                  </button>
                </div>
              </div>

              {deliveryType === 'delivery' && (
                <div className="space-y-3 p-4 rounded-xl bg-stone-50 border border-stone-200">
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="CEP *"
                      value={address.cep}
                      onChange={(e) => setAddress({ ...address, cep: e.target.value })}
                      className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Estado (UF) *"
                      value={address.state}
                      onChange={(e) => setAddress({ ...address, state: e.target.value })}
                      className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="Cidade *"
                      value={address.city}
                      onChange={(e) => setAddress({ ...address, city: e.target.value })}
                      className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Bairro *"
                      value={address.neighborhood}
                      onChange={(e) => setAddress({ ...address, neighborhood: e.target.value })}
                      className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      placeholder="Rua / Av. *"
                      value={address.street}
                      onChange={(e) => setAddress({ ...address, street: e.target.value })}
                      className="col-span-2 px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Nº *"
                      value={address.number}
                      onChange={(e) => setAddress({ ...address, number: e.target.value })}
                      className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold text-stone-700">Forma de Pagamento</p>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: 'pix' as const, label: 'PIX', icon: QrCode },
                    { id: 'cartao' as const, label: 'Cartão', icon: CreditCard },
                    { id: 'dinheiro' as const, label: 'Dinheiro', icon: Banknote },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPaymentType(opt.id)}
                        className={`flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl border text-xs font-semibold transition-colors ${
                          paymentType === opt.id
                            ? 'border-stone-900 bg-stone-900 text-white'
                            : 'border-stone-200 bg-stone-50 text-stone-700'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Observações (opcional)
                </label>
                <textarea
                  rows={2}
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="Ex: Troco para R$ 100, ponto de referência..."
                  className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg resize-none"
                />
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-stone-100">
                <span className="text-sm font-semibold text-stone-700">Total a Pagar</span>
                <span className="text-2xl font-bold font-mono-num text-stone-900">
                  {formatCurrency(cartTotal)}
                </span>
              </div>

              <button
                type="submit"
                disabled={submittingOrder}
                className="w-full py-3.5 rounded-xl font-semibold text-sm bg-emerald-600 hover:bg-emerald-700 text-white transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                {submittingOrder ? 'Reservando estoque e enviando...' : 'Confirmar Pedido'}
              </button>
            </form>
          </div>
        )}

        {/* VIEW: MY ORDERS */}
        {tab === 'orders' && (
          <div className="max-w-3xl mx-auto space-y-5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setTab('catalog')}
                className="p-2 rounded-lg hover:bg-stone-200/60 text-stone-600"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="font-display text-2xl font-bold">Meus Pedidos</h2>
            </div>

            {ordersLoading ? (
              <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center text-xs text-stone-500">
                Carregando seus pedidos...
              </div>
            ) : customerOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-stone-200 p-12 text-center space-y-3">
                <Package className="w-10 h-10 text-stone-300 mx-auto" />
                <p className="text-sm text-stone-600">Você ainda não realizou nenhum pedido.</p>
                <button
                  type="button"
                  onClick={() => setTab('catalog')}
                  className="px-5 py-2.5 rounded-lg bg-stone-900 text-white text-xs font-semibold"
                >
                  Ver Catálogo
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {customerOrders.map((o) => {
                  const isCancelled = o.status === 'Cancelado';
                  const normalizedStep =
                    o.status === 'Concluído' ? 4 : ORDER_STEPS.indexOf(o.status);

                  return (
                    <div
                      key={o.docId}
                      className="bg-white rounded-2xl border border-stone-200 overflow-hidden"
                    >
                      <div className="p-4 flex flex-wrap items-center justify-between gap-2 border-b border-stone-100">
                        <div>
                          <p className="font-mono-num text-xs font-bold text-stone-900">
                            {o.orderId}
                          </p>
                          <p className="text-[11px] text-stone-500">{formatDate(o.createdAt)}</p>
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                          <span className="font-semibold text-stone-700">{o.status}</span>
                          <span className="font-mono-num font-bold text-stone-900 text-sm">
                            {formatCurrency(o.finalizedValue || o.subtotal)}
                          </span>
                        </div>
                      </div>

                      {!isCancelled ? (
                        <div className="px-4 py-3 flex items-center gap-1 overflow-x-auto bg-stone-50/70">
                          {ORDER_STEPS.map((step, i) => {
                            const done = normalizedStep > i;
                            const active = normalizedStep === i;
                            return (
                              <React.Fragment key={step}>
                                <div className="flex flex-col items-center shrink-0 min-w-[68px]">
                                  <span
                                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                      active
                                        ? 'bg-stone-900 text-white'
                                        : done
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-stone-200 text-stone-500'
                                    }`}
                                  >
                                    {done ? <Check className="w-3 h-3" /> : i + 1}
                                  </span>
                                  <span className="text-[10px] mt-1 text-stone-600 font-medium whitespace-nowrap">
                                    {step}
                                  </span>
                                </div>
                                {i < ORDER_STEPS.length - 1 && (
                                  <div
                                    className={`h-0.5 flex-1 min-w-[16px] mb-4 ${
                                      done ? 'bg-emerald-600' : 'bg-stone-200'
                                    }`}
                                  />
                                )}
                              </React.Fragment>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="px-4 py-2.5 bg-red-50 text-red-700 text-xs font-medium">
                          Pedido cancelado{o.cancelReason ? ` · ${o.cancelReason}` : ''}
                        </div>
                      )}

                      {o.trackingCode && (
                        <div className="px-4 py-2.5 bg-sky-50 border-t border-sky-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-mono-num font-semibold text-sky-900">
                            Rastreio: {o.trackingCode}
                          </span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(o.trackingCode || '');
                                onToast('Código copiado!', 'info');
                              }}
                              className="inline-flex items-center gap-1 text-sky-700 font-semibold hover:underline"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              Copiar
                            </button>
                            {o.trackingType === 'correios' ? (
                              <a
                                href={`https://rastreamento.correios.com.br/app/index.php?objeto=${o.trackingCode}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-sky-700 font-semibold hover:underline"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                Rastrear
                              </a>
                            ) : (
                              o.trackingLink && (
                                <a
                                  href={o.trackingLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-sky-700 font-semibold hover:underline"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  Rastrear
                                </a>
                              )
                            )}
                          </div>
                        </div>
                      )}

                      <div className="p-3 border-t border-stone-100 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailOrder(o)}
                          className="flex-1 py-2 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                        >
                          Ver Detalhes
                        </button>
                        <button
                          type="button"
                          onClick={() => repeatOrder(o)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Repetir Pedido
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* VIEW: PROFILE */}
        {tab === 'profile' && (
          <div className="max-w-md mx-auto space-y-5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setTab('catalog')}
                className="p-2 rounded-lg hover:bg-stone-200/60 text-stone-600"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="font-display text-2xl font-bold">Meu Perfil</h2>
            </div>

            <form
              onSubmit={handleSaveProfile}
              className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.name}
                  onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  WhatsApp
                </label>
                <input
                  type="tel"
                  required
                  value={profileForm.whatsapp}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      whatsapp: maskPhoneValue(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  required
                  value={profileForm.email}
                  onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                />
              </div>

              <div className="pt-2 border-t border-stone-100 space-y-3">
                <p className="text-[11px] text-stone-500">
                  Preencha abaixo apenas se desejar alterar sua senha ou e-mail:
                </p>
                <input
                  type="password"
                  placeholder="Senha atual"
                  value={profileForm.currentPass}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, currentPass: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                />
                <input
                  type="password"
                  placeholder="Nova senha (mín. 6 caracteres)"
                  minLength={6}
                  value={profileForm.newPass}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, newPass: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full py-3 rounded-xl font-semibold text-sm text-stone-950 disabled:opacity-50"
                style={{ backgroundColor: settings.colorAccent || '#C59B27' }}
              >
                {savingProfile ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </form>
          </div>
        )}

        {/* VIEW: AUTH */}
        {tab === 'auth' && (
          <div className="max-w-sm mx-auto mt-4">
            <div className="bg-white rounded-2xl border border-stone-200 p-6 space-y-5">
              <div className="text-center space-y-1">
                <h2 className="font-display text-2xl font-bold">
                  {authMode === 'login' ? 'Entrar na Conta' : 'Criar Conta'}
                </h2>
                <p className="text-xs text-stone-500">
                  {authMode === 'login'
                    ? 'Acompanhe seus pedidos e finalize compras rapidamente'
                    : 'Cadastre-se em segundos para comprar'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 rounded-lg text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className={`py-2 rounded-md transition-colors ${
                    authMode === 'login' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'
                  }`}
                >
                  Entrar
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('register')}
                  className={`py-2 rounded-md transition-colors ${
                    authMode === 'register'
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-500'
                  }`}
                >
                  Cadastrar
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3">
                {authMode === 'register' && (
                  <>
                    <input
                      type="text"
                      required
                      placeholder="Nome completo *"
                      value={authForm.name}
                      onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                      className="w-full px-3 py-2.5 text-sm border border-stone-200 rounded-lg"
                    />
                    <input
                      type="tel"
                      required
                      placeholder="WhatsApp * (11) 99999-9999"
                      value={authForm.whatsapp}
                      onChange={(e) =>
                        setAuthForm({
                          ...authForm,
                          whatsapp: maskPhoneValue(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2.5 text-sm border border-stone-200 rounded-lg"
                    />
                  </>
                )}
                <input
                  type="email"
                  required
                  placeholder="E-mail *"
                  value={authForm.email}
                  onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                  className="w-full px-3 py-2.5 text-sm border border-stone-200 rounded-lg"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Senha *"
                  value={authForm.password}
                  onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                  className="w-full px-3 py-2.5 text-sm border border-stone-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-xl font-semibold text-sm text-stone-950 disabled:opacity-50"
                  style={{ backgroundColor: settings.colorAccent || '#C59B27' }}
                >
                  {authBusy
                    ? 'Aguarde...'
                    : authMode === 'login'
                    ? 'Entrar'
                    : 'Criar Conta'}
                </button>
              </form>

              <div className="flex items-center justify-between text-xs pt-1">
                {authMode === 'login' && (
                  <button
                    type="button"
                    onClick={handleResetPassword}
                    className="text-amber-700 hover:underline font-medium"
                  >
                    Esqueci minha senha
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTab('catalog')}
                  className="text-stone-500 hover:text-stone-800 ml-auto"
                >
                  Voltar ao catálogo
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-stone-200 bg-white py-6 px-4 text-center text-xs text-stone-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span className="font-display font-semibold text-stone-800">
            {settings.storeName || 'TABACARIA PREMIUM'}
          </span>
          <div className="flex items-center gap-4">
            {storeWaClean.length >= 10 && (
              <a
                href={`https://wa.me/${storeWaClean}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-emerald-700 font-medium hover:underline"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Atendimento WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-stone-400 hover:text-stone-700 transition-colors"
            >
              Acesso Administrativo
            </button>
          </div>
        </div>
      </footer>

      {/* Lightbox */}
      {lightboxSrc && (
        <div
          onClick={() => setLightboxSrc(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <img
            src={lightboxSrc}
            alt="Visualização ampliada"
            className="max-w-full max-h-[88vh] object-contain rounded-lg"
          />
          <button
            type="button"
            onClick={() => setLightboxSrc(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Order Detail Modal */}
      {detailOrder && (
        <div
          onClick={() => setDetailOrder(null)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl"
          >
            <div className="p-4 border-b border-stone-100 flex items-center justify-between">
              <h3 className="font-display font-bold text-base">
                Pedido {detailOrder.orderId}
              </h3>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-stone-50">
                <div>
                  <span className="text-stone-400 block">Data</span>
                  <span className="font-semibold">{formatDate(detailOrder.createdAt)}</span>
                </div>
                <div>
                  <span className="text-stone-400 block">Status</span>
                  <span className="font-semibold">{detailOrder.status}</span>
                </div>
                <div>
                  <span className="text-stone-400 block">Pagamento</span>
                  <span className="font-semibold uppercase">{detailOrder.paymentType}</span>
                </div>
                <div>
                  <span className="text-stone-400 block">Recebimento</span>
                  <span className="font-semibold">
                    {detailOrder.deliveryType === 'pickup' ? 'Retirada' : 'Entrega'}
                  </span>
                </div>
              </div>
              <div className="divide-y divide-stone-100">
                {detailOrder.products.map((p, idx) => (
                  <div key={idx} className="py-2 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-stone-900">{p.name}</p>
                      <p className="text-stone-400 font-mono-num">
                        {p.quantity}x {formatCurrency(p.price)}
                      </p>
                    </div>
                    <span className="font-mono-num font-bold">
                      {formatCurrency(p.price * p.quantity)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between pt-2 border-t border-stone-200 text-sm font-bold">
                <span>Total</span>
                <span className="font-mono-num">
                  {formatCurrency(detailOrder.finalizedValue || detailOrder.subtotal)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
