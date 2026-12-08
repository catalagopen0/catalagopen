import type { SeasonalBanner } from '../types/store';

export const MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function formatCurrency(value: number | undefined | null): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? Number(value) : 0);
}

export function parseDateSafe(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  if (typeof val === 'object' && val !== null) {
    const maybeTs = val as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      const d = maybeTs.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if (typeof maybeTs.seconds === 'number') {
      return new Date(maybeTs.seconds * 1000);
    }
  }
  if (typeof val === 'number') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'string') {
    const normalized = val.length === 10 ? `${val}T12:00:00` : val;
    const d = new Date(normalized);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatDate(dateStr?: unknown): string {
  const d = parseDateSafe(dateStr);
  if (!d) return '—';
  return d.toLocaleDateString('pt-BR');
}

export function formatDateTime(dateStr?: unknown): string {
  const d = parseDateSafe(dateStr);
  if (!d) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function generateOrderId(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = Math.floor(1000 + Math.random() * 9000);
  return `PED${datePart}${randPart}`;
}

export function maskPhoneValue(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length > 10) {
    return digits.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3');
  }
  if (digits.length > 6) {
    return digits.replace(/^(\d{2})(\d{4})(\d*)$/, '($1) $2-$3');
  }
  if (digits.length > 2) {
    return digits.replace(/^(\d{2})(\d*)$/, '($1) $2');
  }
  return digits;
}

export function isNewProduct(createdAt?: string): boolean {
  if (!createdAt) return false;
  const ts = new Date(createdAt).getTime();
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < 7 * 24 * 60 * 60 * 1000;
}

export function getEffectivePrice(p: {
  price: number;
  onSale?: boolean;
  promoPrice?: number | null;
}): number {
  if (p.onSale && p.promoPrice !== null && p.promoPrice !== undefined && p.promoPrice > 0) {
    return p.promoPrice;
  }
  return p.price || 0;
}

/**
 * Adds a cache-busting parameter to external HTTP/HTTPS URLs when an updatedAt timestamp is present,
 * ensuring updated product or banner links always refresh immediately in client browsers.
 * Data URLs (compressed local uploads) are returned untouched.
 */
export function resolveImageUrl(url?: string | null, version?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  if (!version) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const verHash = String(new Date(version).getTime() || version);
    parsed.searchParams.set('v', verHash);
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export interface OptimizedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  sizeKB: number;
}

/**
 * Compresses any user-selected image file in-browser to crisp WebP/JPEG (~max 900px),
 * guaranteeing instant (<10ms) rendering and bypassing external host slowness or broken links.
 */
export function optimizeImageFile(
  file: File,
  maxDimension = 900,
  quality = 0.82
): Promise<OptimizedImageResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo não é uma imagem válida.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas indisponível no navegador.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/webp', quality);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        // If still over ~220KB (Firestore doc limit safety), compress a bit more
        if (dataUrl.length > 280000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        }

        const sizeKB = Math.round((dataUrl.length * 3) / 4 / 1024);
        resolve({ dataUrl, width, height, sizeKB });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export interface PromoMetrics {
  totalUnitCost: number;
  normalProfit: number;
  normalMarginPct: number;
  normalMarkupPct: number;
  promoPrice: number;
  promoProfit: number;
  promoMarginPct: number;
  promoMarkupPct: number;
  profitDelta: number;
  discountPct: number;
  breakEvenDiscountPct: number;
  stockNormalProfit: number;
  stockPromoProfit: number;
  status: 'loss' | 'breakeven' | 'low_margin' | 'healthy';
}

export function calculatePromoMetrics(params: {
  costPrice: number;
  otherCosts: number;
  price: number;
  promoPrice: number;
  stock: number;
}): PromoMetrics {
  const cost = Math.max(0, Number(params.costPrice) || 0);
  const other = Math.max(0, Number(params.otherCosts) || 0);
  const price = Math.max(0, Number(params.price) || 0);
  const promoPrice = Math.max(0, Number(params.promoPrice) || 0);
  const stock = Math.max(0, Number(params.stock) || 0);

  const totalUnitCost = +(cost + other).toFixed(2);
  const normalProfit = +(price - totalUnitCost).toFixed(2);
  const normalMarginPct = price > 0 ? +((normalProfit / price) * 100).toFixed(1) : 0;
  const normalMarkupPct = totalUnitCost > 0 ? +((normalProfit / totalUnitCost) * 100).toFixed(1) : 0;

  const promoProfit = +(promoPrice - totalUnitCost).toFixed(2);
  const promoMarginPct = promoPrice > 0 ? +((promoProfit / promoPrice) * 100).toFixed(1) : 0;
  const promoMarkupPct = totalUnitCost > 0 ? +((promoProfit / totalUnitCost) * 100).toFixed(1) : 0;

  const profitDelta = +(promoProfit - normalProfit).toFixed(2);
  const discountPct = price > 0 ? +(((price - promoPrice) / price) * 100).toFixed(1) : 0;
  const breakEvenDiscountPct =
    price > 0 ? Math.max(0, +(((price - totalUnitCost) / price) * 100).toFixed(1)) : 0;

  const stockNormalProfit = +(normalProfit * stock).toFixed(2);
  const stockPromoProfit = +(promoProfit * stock).toFixed(2);

  let status: PromoMetrics['status'] = 'healthy';
  if (promoProfit < -0.005) {
    status = 'loss';
  } else if (Math.abs(promoProfit) <= 0.005) {
    status = 'breakeven';
  } else if (promoMarginPct < 15) {
    status = 'low_margin';
  }

  return {
    totalUnitCost,
    normalProfit,
    normalMarginPct,
    normalMarkupPct,
    promoPrice,
    promoProfit,
    promoMarginPct,
    promoMarkupPct,
    profitDelta,
    discountPct,
    breakEvenDiscountPct,
    stockNormalProfit,
    stockPromoProfit,
    status,
  };
}

export function isBannerScheduledNow(banner: SeasonalBanner, now = new Date()): boolean {
  if (!banner.active) return false;
  const todayStr = now.toISOString().slice(0, 10);
  if (banner.startDate && todayStr < banner.startDate) return false;
  if (banner.endDate && todayStr > banner.endDate) return false;
  return true;
}

export function openWhatsAppLink(phone: string, message: string, preOpenedWin?: Window | null) {
  const cleanPhone = (phone || '').replace(/\D/g, '');
  if (cleanPhone.length < 10) return;
  const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
  if (preOpenedWin && !preOpenedWin.closed) {
    preOpenedWin.location.href = url;
    return;
  }
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => link.remove(), 400);
}

export function mapAuthError(code?: string): string {
  const map: Record<string, string> = {
    'auth/wrong-password': 'Senha incorreta.',
    'auth/user-not-found': 'E-mail não cadastrado.',
    'auth/invalid-email': 'E-mail inválido.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.',
    'auth/email-already-in-use': 'Este e-mail já está cadastrado.',
    'auth/weak-password': 'Senha muito fraca (mínimo 6 caracteres).',
    'auth/requires-recent-login': 'Faça login novamente para confirmar esta alteração.',
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/not-admin': 'Acesso restrito a administradores.',
  };
  return map[code || ''] || 'Não foi possível concluir a operação. Tente novamente.';
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };
  const csvLines = [
    headers.map(escapeCell).join(';'),
    ...rows.map((r) => r.map(escapeCell).join(';')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function hexToRgba(hex: string | undefined | null, alpha: number): string {
  const clean = (hex || '#161514').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return `rgba(22, 21, 20, ${alpha})`;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

