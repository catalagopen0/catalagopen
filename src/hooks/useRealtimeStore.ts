import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  getDoc,
  getDocs,
  setDoc,
} from 'firebase/firestore';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, db, ADMIN_EMAIL } from '../lib/firebase';
import { parseDateSafe } from '../lib/utils';
import type {
  Product,
  Order,
  CustomerProfile,
  StoreSettings,
  SeasonalBanner,
  StockMovement,
  PaymentRecord,
  ExpenseRecord,
} from '../types/store';

export const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'TABACARIA PREMIUM',
  whatsapp: '5511952035011',
  logoUrl: '',
  colorPrimary: '#161514',
  colorAccent: '#C59B27',
  colorBackground: '#FAF8F5',
  heroVisible: true,
  heroTag: 'Curadoria Exclusiva',
  heroTitle: 'Essências, Pods e Acessórios Selecionados',
  heroSub: 'Catálogo atualizado em tempo real com entrega rápida e atendimento personalizado.',
  heroBtnTxt: 'Explorar Catálogo',
  promoActive: false,
  promoHideHero: false,
  promoBannerImg: '',
  promoBannerTag: '',
  promoBannerTitle: '',
  promoBannerSub: '',
  promoBannerBtn: 'Ver Promoções',
  promoBannerColor: '#C59B27',
  seasonalTheme: 'auto',
  seasonalIntensity: 'festive',
};

function sortByCreatedAtDesc<T extends { createdAt?: unknown }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const da = parseDateSafe(a.createdAt)?.getTime() ?? 0;
    const dbTime = parseDateSafe(b.createdAt)?.getTime() ?? 0;
    return dbTime - da;
  });
}

export function useAuthState() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        try {
          const snap = await getDoc(doc(db, 'users', u.uid));
          if (snap.exists()) {
            setProfile({ uid: u.uid, ...(snap.data() as Omit<CustomerProfile, 'uid'>) });
          } else {
            setProfile({
              uid: u.uid,
              name: u.displayName || u.email?.split('@')[0] || 'Cliente',
              email: u.email || '',
              whatsapp: '',
            });
          }
        } catch {
          setProfile(null);
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const isAdmin =
    Boolean(user?.email) && user!.email!.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  return { user, profile, setProfile, authReady, isAdmin };
}

export function useRealtimeCatalog() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [seasonalBanners, setSeasonalBanners] = useState<SeasonalBanner[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);

  useEffect(() => {
    let active = true;
    let loadedProducts = false;
    let loadedSettings = false;
    const markReady = () => {
      if (active && loadedProducts && loadedSettings) {
        setLoading(false);
        setLastSyncAt(new Date());
      }
    };

    const safetyTimer = setTimeout(() => {
      if (active) setLoading(false);
    }, 4500);

    // Immediate HTTP fetch fallback + real-time listeners (prevents hanging on slow/blocked WebSockets)
    Promise.allSettled([
      getDocs(collection(db, 'products')),
      getDoc(doc(db, 'settings', 'general')),
      getDoc(doc(db, 'settings', 'categories')),
      getDoc(doc(db, 'settings', 'banners')),
    ]).then(([prodRes, genRes, catRes, banRes]) => {
      if (!active) return;

      if (prodRes.status === 'fulfilled') {
        const list = prodRes.value.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
          .filter((p) => p.active !== false)
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setProducts(list);
      }
      loadedProducts = true;

      if (genRes.status === 'fulfilled' && genRes.value.exists()) {
        setSettings({
          ...DEFAULT_SETTINGS,
          ...(genRes.value.data() as Partial<StoreSettings>),
        });
      }
      loadedSettings = true;

      if (catRes.status === 'fulfilled' && catRes.value.exists()) {
        const data = catRes.value.data() as { list?: string[] };
        setCategories(Array.isArray(data.list) ? data.list : []);
      }

      if (banRes.status === 'fulfilled' && banRes.value.exists()) {
        const data = banRes.value.data() as { items?: SeasonalBanner[] };
        const items = Array.isArray(data.items) ? data.items : [];
        setSeasonalBanners([...items].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99)));
      }

      markReady();
    });

    const unsubProducts = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
          .filter((p) => p.active !== false)
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setProducts(list);
        loadedProducts = true;
        setLastSyncAt(new Date());
        markReady();
      },
      () => {
        loadedProducts = true;
        markReady();
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'general'),
      (snap) => {
        if (snap.exists()) {
          setSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<StoreSettings>) });
        }
        loadedSettings = true;
        markReady();
      },
      () => {
        loadedSettings = true;
        markReady();
      }
    );

    const unsubCategories = onSnapshot(doc(db, 'settings', 'categories'), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as { list?: string[] };
        setCategories(Array.isArray(data.list) ? data.list : []);
      } else {
        setCategories([]);
      }
    });

    const unsubBanners = onSnapshot(doc(db, 'settings', 'banners'), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as { items?: SeasonalBanner[] };
        const items = Array.isArray(data.items) ? data.items : [];
        setSeasonalBanners([...items].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99)));
      } else {
        setSeasonalBanners([]);
      }
    });

    return () => {
      active = false;
      clearTimeout(safetyTimer);
      unsubProducts();
      unsubSettings();
      unsubCategories();
      unsubBanners();
    };
  }, []);

  return {
    products,
    categories,
    settings,
    seasonalBanners,
    loading,
    lastSyncAt,
  };
}

export function useCustomerOrders(userId?: string) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!userId) {
      setOrders([]);
      return;
    }
    setLoading(true);
    const q = query(collection(db, 'orders'), where('customerId', '==', userId));

    getDocs(q)
      .then((snap) => {
        const list = snap.docs.map((d) => ({
          docId: d.id,
          ...(d.data() as Omit<Order, 'docId'>),
        }));
        setOrders(sortByCreatedAtDesc(list));
        setLoading(false);
      })
      .catch(() => setLoading(false));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          docId: d.id,
          ...(d.data() as Omit<Order, 'docId'>),
        }));
        setOrders(sortByCreatedAtDesc(list));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [userId]);

  return { orders, loading };
}

export function useAdminRealtimeData(enabled: boolean) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [clients, setClients] = useState<CustomerProfile[]>([]);
  const [paymentHistory, setPaymentHistory] = useState<PaymentRecord[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAllOnce = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError(null);
    try {
      const [ordSnap, usersSnap, paySnap, logSnap, expSnap] = await Promise.all([
        getDocs(collection(db, 'orders')),
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'paymentHistory')),
        getDoc(doc(db, 'settings', 'inventory_log')),
        getDoc(doc(db, 'settings', 'expenses')),
      ]);

      setOrders(
        sortByCreatedAtDesc(
          ordSnap.docs.map((d) => ({ docId: d.id, ...(d.data() as Omit<Order, 'docId'>) }))
        )
      );
      setClients(
        sortByCreatedAtDesc(
          usersSnap.docs.map((d) => ({
            uid: d.id,
            ...(d.data() as Omit<CustomerProfile, 'uid'>),
          }))
        )
      );
      setPaymentHistory(
        sortByCreatedAtDesc(
          paySnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PaymentRecord, 'id'>),
          }))
        )
      );
      if (logSnap.exists()) {
        const data = logSnap.data() as { entries?: StockMovement[] };
        setStockMovements(Array.isArray(data.entries) ? data.entries : []);
      }
      if (expSnap.exists()) {
        const data = expSnap.data() as { items?: ExpenseRecord[] };
        setExpenses(Array.isArray(data.items) ? data.items : []);
      }
    } catch (err) {
      console.error('Erro ao carregar dados do admin:', err);
      setError(
        err instanceof Error
          ? err.message
          : 'Erro de permissão ou conexão ao carregar dados do Firestore.'
      );
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;

    fetchAllOnce();

    const unsubOrders = onSnapshot(
      collection(db, 'orders'),
      (snap) => {
        setOrders(
          sortByCreatedAtDesc(
            snap.docs.map((d) => ({ docId: d.id, ...(d.data() as Omit<Order, 'docId'>) }))
          )
        );
        setLoading(false);
      },
      (err) => {
        console.error('onSnapshot orders error:', err);
      }
    );

    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setClients(
          sortByCreatedAtDesc(
            snap.docs.map((d) => ({
              uid: d.id,
              ...(d.data() as Omit<CustomerProfile, 'uid'>),
            }))
          )
        );
      },
      (err) => {
        console.error('onSnapshot users error:', err);
      }
    );

    const unsubPayments = onSnapshot(
      collection(db, 'paymentHistory'),
      (snap) => {
        setPaymentHistory(
          sortByCreatedAtDesc(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PaymentRecord, 'id'>),
            }))
          )
        );
      },
      (err) => {
        console.error('onSnapshot paymentHistory error:', err);
      }
    );

    const unsubStockLog = onSnapshot(doc(db, 'settings', 'inventory_log'), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as { entries?: StockMovement[] };
        setStockMovements(Array.isArray(data.entries) ? data.entries : []);
      } else {
        setStockMovements([]);
      }
    });

    const unsubExpenses = onSnapshot(doc(db, 'settings', 'expenses'), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as { items?: ExpenseRecord[] };
        setExpenses(Array.isArray(data.items) ? data.items : []);
      } else {
        setExpenses([]);
      }
    });

    return () => {
      unsubOrders();
      unsubUsers();
      unsubPayments();
      unsubStockLog();
      unsubExpenses();
    };
  }, [enabled, fetchAllOnce]);

  return {
    orders,
    clients,
    paymentHistory,
    stockMovements,
    expenses,
    loading,
    error,
    refresh: fetchAllOnce,
  };
}

export async function recordStockMovements(entries: Omit<StockMovement, 'id' | 'createdAt'>[]) {
  if (!entries.length) return;
  try {
    const ref = doc(db, 'settings', 'inventory_log');
    const snap = await getDoc(ref);
    const prev = snap.exists() && Array.isArray(snap.data().entries) ? snap.data().entries : [];
    const now = new Date().toISOString();
    const stamped: StockMovement[] = entries.map((e, i) => ({
      ...e,
      id: `MOV-${Date.now()}-${i}`,
      createdAt: now,
    }));
    const merged = [...stamped, ...prev].slice(0, 120);
    await setDoc(ref, { entries: merged, updatedAt: now }, { merge: true });
  } catch {
    // Non-blocking fallback
  }
}
