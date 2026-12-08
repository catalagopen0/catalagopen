import { useCallback, useEffect, useState } from 'react';
import { useAuthState, useRealtimeCatalog } from './hooks/useRealtimeStore';
import { StorefrontView } from './components/storefront/StorefrontView';
import { AdminView } from './components/admin/AdminView';
import { ToastContainer, type ToastItem } from './components/ToastContainer';

export default function App() {
  const [mode, setMode] = useState<'store' | 'admin'>(() => {
    if (
      typeof window !== 'undefined' &&
      (window.location.hash === '#admin' ||
        window.location.search.includes('admin=1'))
    ) {
      return 'admin';
    }
    return 'store';
  });

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback(
    (message: string, type: ToastItem['type'] = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const { user, profile, setProfile, authReady, isAdmin } = useAuthState();
  const { products, categories, settings, seasonalBanners, loading } =
    useRealtimeCatalog();

  useEffect(() => {
    if (settings.storeName) {
      document.title =
        mode === 'admin'
          ? `Admin — ${settings.storeName}`
          : settings.storeName;
    }
  }, [settings.storeName, mode]);

  const openAdmin = () => {
    setMode('admin');
    window.history.replaceState(null, '', '#admin');
  };

  const openStore = () => {
    setMode('store');
    window.history.replaceState(null, '', window.location.pathname);
  };

  return (
    <>
      {mode === 'admin' ? (
        <AdminView
          user={user}
          isAdmin={isAdmin}
          products={products}
          categories={categories}
          settings={settings}
          seasonalBanners={seasonalBanners}
          onBackToStore={openStore}
          onToast={showToast}
        />
      ) : (
        <StorefrontView
          products={products}
          categories={categories}
          settings={settings}
          seasonalBanners={seasonalBanners}
          catalogLoading={loading}
          user={user}
          profile={profile}
          setProfile={setProfile}
          authReady={authReady}
          isAdmin={isAdmin}
          onOpenAdmin={openAdmin}
          onToast={showToast}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
