export type OrderStatus =
  | 'Novo'
  | 'Pago'
  | 'Em Separação'
  | 'Em Envio'
  | 'Entregue'
  | 'Concluído'
  | 'Fiado'
  | 'Cancelado';

export type PaymentType =
  | 'pix'
  | 'cartao'
  | 'dinheiro'
  | 'avista'
  | 'fiado'
  | 'parcelado';

export type DeliveryType = 'pickup' | 'delivery';

export interface Product {
  id: string;
  name: string;
  costPrice: number;
  otherCosts: number;
  profitMargin: number;
  price: number;
  stock: number;
  minimumStock: number;
  category: string;
  flavor: string;
  description: string;
  imageUrl: string;
  onSale: boolean;
  discountPct: number;
  promoPrice: number | null;
  visible: boolean;
  active: boolean;
  sku?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CartItem {
  productId: string;
  name: string;
  price: number;
  originalPrice?: number;
  costPrice: number;
  quantity: number;
  imageUrl: string;
}

export interface OrderProduct {
  productId: string;
  name: string;
  price: number;
  costPrice: number;
  quantity: number;
  imageUrl?: string;
}

export interface Installment {
  number: number;
  dueDate: string;
  amount: number;
  status: 'pending' | 'paid';
  paidAt: string | null;
  paidAmount: number;
}

export interface Address {
  cep?: string;
  state?: string;
  city?: string;
  neighborhood?: string;
  street?: string;
  number?: string;
}

export interface Order {
  docId: string;
  orderId: string;
  customerId: string;
  isManual?: boolean;
  customerName: string;
  customerWhatsapp: string;
  customerEmail?: string;
  products: OrderProduct[];
  subtotalProducts?: number;
  interestAmount?: number;
  discountAmount?: number;
  subtotal: number;
  finalizedValue: number;
  deliveryType: DeliveryType;
  address?: Address;
  note?: string;
  paymentType: PaymentType;
  installments?: Installment[];
  totalDebt?: number;
  totalPaid?: number;
  status: OrderStatus;
  stockDeducted?: boolean;
  trackingCode?: string;
  trackingType?: 'correios' | 'link';
  trackingLink?: string;
  cancelReason?: string;
  cancelledAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CustomerProfile {
  uid: string;
  name: string;
  whatsapp: string;
  email: string;
  role?: string;
  createdAt?: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  docId: string;
  customerName: string;
  customerWhatsapp: string;
  amount: number;
  note: string;
  allPaid: boolean;
  paymentType: string;
  createdAt: string;
}

export type BannerSeasonPreset =
  | 'black-friday'
  | 'natal'
  | 'pascoa'
  | 'verao'
  | 'carnaval'
  | 'namorados'
  | 'queima-estoque'
  | 'lancamento'
  | 'custom';

export type SeasonalSiteTheme =
  | 'none'
  | 'auto'
  | 'natal'
  | 'pascoa'
  | 'black-friday'
  | 'verao'
  | 'carnaval'
  | 'namorados';

export interface SeasonalBanner {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  buttonText: string;
  imageUrl: string;
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  overlayOpacity: number;
  align: 'left' | 'center';
  layout?: 'split' | 'overlay';
  targetCategory: string; // 'promo' | 'all' | category slug
  discountHighlight?: string;
  preset: BannerSeasonPreset;
  active: boolean;
  startDate?: string; // YYYY-MM-DD
  endDate?: string;   // YYYY-MM-DD
  priority: number;
  updatedAt?: string;
}

export interface StoreSettings {
  storeName: string;
  whatsapp: string;
  logoUrl: string;
  colorPrimary: string;
  colorAccent: string;
  colorBackground: string;
  heroVisible: boolean;
  heroTag: string;
  heroTitle: string;
  heroSub: string;
  heroBtnTxt: string;
  promoActive: boolean;
  promoHideHero: boolean;
  promoBannerImg: string;
  promoBannerTag?: string;
  promoBannerTitle: string;
  promoBannerSub: string;
  promoBannerBtn: string;
  promoBannerColor: string;
  seasonalTheme?: SeasonalSiteTheme;
  seasonalIntensity?: 'subtle' | 'festive';
  updatedAt?: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  previousStock: number;
  delta: number;
  newStock: number;
  reason: 'venda_online' | 'venda_manual' | 'ajuste_manual' | 'reposicao' | 'estorno' | 'cadastro';
  referenceId?: string;
  note?: string;
  createdAt: string;
}

export type ExpenseCategory =
  | 'estoque'
  | 'frete'
  | 'embalagem'
  | 'taxas'
  | 'fixas'
  | 'retirada'
  | 'outros';

export interface ExpenseRecord {
  id: string;
  description: string;
  category: ExpenseCategory;
  amount: number;
  date: string; // YYYY-MM-DD
  note?: string;
  createdAt: string;
}

