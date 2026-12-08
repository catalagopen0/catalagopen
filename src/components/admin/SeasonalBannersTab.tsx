import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Calendar,
  Monitor,
  Smartphone,
  Save,
  Sparkles,
  Eye,
  EyeOff,
} from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatDate, hexToRgba, isBannerScheduledNow, resolveImageUrl } from '../../lib/utils';
import { ImageUploaderField } from '../ImageUploaderField';
import type {
  BannerSeasonPreset,
  SeasonalBanner,
  SeasonalSiteTheme,
  StoreSettings,
} from '../../types/store';

interface SeasonalBannersTabProps {
  banners: SeasonalBanner[];
  categories: string[];
  settings?: StoreSettings;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warn') => void;
}

const SEASON_PRESETS: Record<
  BannerSeasonPreset,
  {
    label: string;
    tag: string;
    title: string;
    subtitle: string;
    buttonText: string;
    discountHighlight: string;
    backgroundColor: string;
    accentColor: string;
    textColor: string;
  }
> = {
  'black-friday': {
    label: 'Black Friday',
    tag: 'Black Week',
    title: 'Descontos Exclusivos em Toda a Linha',
    subtitle: 'Preços especiais por tempo limitado em pods, essências e acessórios.',
    buttonText: 'Aproveitar Ofertas',
    discountHighlight: 'ATÉ 35% OFF',
    backgroundColor: '#0E0E10',
    accentColor: '#EAB308',
    textColor: '#FFFFFF',
  },
  natal: {
    label: 'Natal & Fim de Ano',
    tag: 'Edição Festiva',
    title: 'Presentes & Kits Especiais de Fim de Ano',
    subtitle: 'Seleção curada com condições especiais para celebrar em grande estilo.',
    buttonText: 'Ver Seleção Natal',
    discountHighlight: 'KITS ESPECIAIS',
    backgroundColor: '#1E2923',
    accentColor: '#D4AF37',
    textColor: '#FAF8F5',
  },
  pascoa: {
    label: 'Páscoa',
    tag: 'Especial de Páscoa',
    title: 'Sabores & Kits Especiais para a Páscoa',
    subtitle: 'Seleção doce e refrescante com ofertas exclusivas por tempo limitado.',
    buttonText: 'Ver Seleção Páscoa',
    discountHighlight: 'PÁSCOA',
    backgroundColor: '#2E1842',
    accentColor: '#FACC15',
    textColor: '#FDF4FF',
  },
  verao: {
    label: 'Verão & Sabores Ice',
    tag: 'Temporada Verão',
    title: 'Sabores Refrescantes para o Verão',
    subtitle: 'Linhas mentoladas e frutadas selecionadas com entrega expressa.',
    buttonText: 'Explorar Sabores',
    discountHighlight: 'EDIÇÃO VERÃO',
    backgroundColor: '#0F2933',
    accentColor: '#38BDF8',
    textColor: '#FFFFFF',
  },
  carnaval: {
    label: 'Carnaval',
    tag: 'Esquenta Carnaval',
    title: 'Combo Prático para Curtir o Feriado',
    subtitle: 'Pods descartáveis de alta duração com descontos progressivos.',
    buttonText: 'Garantir o Meu',
    discountHighlight: '20% OFF',
    backgroundColor: '#2E1065',
    accentColor: '#F59E0B',
    textColor: '#FFFFFF',
  },
  namorados: {
    label: 'Dia dos Namorados',
    tag: 'Especial Casal',
    title: 'Kits Duplos com Condição Especial',
    subtitle: 'Monte sua combinação favorita com vantagens exclusivas.',
    buttonText: 'Ver Combos',
    discountHighlight: 'COMBOS 2x',
    backgroundColor: '#3B0A1B',
    accentColor: '#FB7185',
    textColor: '#FFF1F2',
  },
  'queima-estoque': {
    label: 'Queima de Estoque',
    tag: 'Últimas Unidades',
    title: 'Liquidação de Estoque Selecionado',
    subtitle: 'Renovação de vitrine com preços imperdíveis enquanto durar o estoque.',
    buttonText: 'Ver Liquidação',
    discountHighlight: 'QUEIMA TOTAL',
    backgroundColor: '#291509',
    accentColor: '#F97316',
    textColor: '#FFFFFF',
  },
  lancamento: {
    label: 'Lançamento',
    tag: 'Novidade na Loja',
    title: 'Acabaram de Chegar Novos Sabores',
    subtitle: 'Conheça os lançamentos mais procurados já disponíveis em estoque.',
    buttonText: 'Conferir Novidades',
    discountHighlight: 'NOVO',
    backgroundColor: '#161514',
    accentColor: '#C59B27',
    textColor: '#FFFFFF',
  },
  custom: {
    label: 'Personalizado',
    tag: 'Campanha Especial',
    title: 'Título da Campanha Sazonal',
    subtitle: 'Descrição objetiva da sua oferta ou período promocional.',
    buttonText: 'Ver Produtos',
    discountHighlight: 'OFERTA',
    backgroundColor: '#161514',
    accentColor: '#C59B27',
    textColor: '#FFFFFF',
  },
};

function createEmptyBanner(): SeasonalBanner {
  const p = SEASON_PRESETS['black-friday'];
  return {
    id: `BN-${Date.now()}`,
    title: p.title,
    subtitle: p.subtitle,
    tag: p.tag,
    buttonText: p.buttonText,
    imageUrl: '',
    backgroundColor: p.backgroundColor,
    accentColor: p.accentColor,
    textColor: p.textColor,
    overlayOpacity: 60,
    align: 'left',
    layout: 'split',
    targetCategory: 'promo',
    discountHighlight: p.discountHighlight,
    preset: 'black-friday',
    active: true,
    startDate: '',
    endDate: '',
    priority: 1,
    updatedAt: new Date().toISOString(),
  };
}

export const SeasonalBannersTab: React.FC<SeasonalBannersTabProps> = ({
  banners,
  categories,
  settings,
  onToast,
}) => {
  const [editing, setEditing] = useState<SeasonalBanner>(() =>
    banners[0] ? { ...banners[0] } : createEmptyBanner()
  );
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [saving, setSaving] = useState(false);
  const [savingTheme, setSavingTheme] = useState(false);

  const currentSiteTheme: SeasonalSiteTheme = settings?.seasonalTheme || 'auto';
  const currentIntensity: 'subtle' | 'festive' = settings?.seasonalIntensity || 'festive';

  const handleSaveSiteTheme = async (
    nextTheme: SeasonalSiteTheme,
    nextIntensity: 'subtle' | 'festive'
  ) => {
    setSavingTheme(true);
    try {
      await setDoc(
        doc(db, 'settings', 'general'),
        {
          seasonalTheme: nextTheme,
          seasonalIntensity: nextIntensity,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      const labelMap: Record<SeasonalSiteTheme, string> = {
        none: 'Enfeites desativados (visual padrão)',
        auto: 'Enfeites automáticos conforme o banner no ar',
        natal: 'Decoração de Natal ativada na loja!',
        pascoa: 'Decoração de Páscoa ativada na loja!',
        'black-friday': 'Decoração Black Friday ativada na loja!',
        verao: 'Decoração de Verão ativada na loja!',
        carnaval: 'Decoração de Carnaval ativada na loja!',
        namorados: 'Decoração Dia dos Namorados ativada na loja!',
      };
      onToast(labelMap[nextTheme], 'success');
    } catch {
      onToast('Erro ao salvar tema sazonal.', 'error');
    } finally {
      setSavingTheme(false);
    }
  };

  const applyPreset = (preset: BannerSeasonPreset) => {
    const p = SEASON_PRESETS[preset];
    setEditing((prev) => ({
      ...prev,
      preset,
      tag: p.tag,
      title: p.title,
      subtitle: p.subtitle,
      buttonText: p.buttonText,
      discountHighlight: p.discountHighlight,
      backgroundColor: p.backgroundColor,
      accentColor: p.accentColor,
      textColor: p.textColor,
    }));
  };

  const persistBanners = async (nextList: SeasonalBanner[], msg: string) => {
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'banners'), {
        items: nextList,
        updatedAt: new Date().toISOString(),
      });
      onToast(msg, 'success');
    } catch {
      onToast('Erro ao salvar banners.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCurrent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing.title.trim()) {
      onToast('Informe o título do banner.', 'error');
      return;
    }
    const stamped: SeasonalBanner = {
      ...editing,
      updatedAt: new Date().toISOString(),
    };
    const exists = banners.some((b) => b.id === stamped.id);
    const nextList = exists
      ? banners.map((b) => (b.id === stamped.id ? stamped : b))
      : [...banners, stamped];
    await persistBanners(nextList, 'Banner sazonal publicado em tempo real!');
  };

  const handleToggleActive = async (b: SeasonalBanner) => {
    const nextList = banners.map((item) =>
      item.id === b.id ? { ...item, active: !item.active, updatedAt: new Date().toISOString() } : item
    );
    if (editing.id === b.id) {
      setEditing((prev) => ({ ...prev, active: !prev.active }));
    }
    await persistBanners(nextList, b.active ? 'Banner pausado.' : 'Banner ativado!');
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Remover este banner sazonal?')) return;
    const nextList = banners.filter((b) => b.id !== id);
    await persistBanners(nextList, 'Banner removido.');
    if (editing.id === id) {
      setEditing(nextList[0] ? { ...nextList[0] } : createEmptyBanner());
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-stone-900">
            Banners Sazonais & Campanhas
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            Crie, agende por datas e personalize banners totalmente editáveis com atualização instantânea na loja.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing(createEmptyBanner())}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
        >
          <Plus className="w-4 h-4" />
          Novo Banner Sazonal
        </button>
      </div>

      {/* Whole-Site Seasonal Decorations Control */}
      <div className="bg-white rounded-xl border border-stone-200 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-stone-900 inline-flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-600" />
              Enfeites & Clima Sazonal em Toda a Loja
            </h3>
            <p className="text-[11px] text-stone-500 mt-0.5">
              Enfeita o topo e o ambiente da loja (neve e bolas no Natal, ovos na Páscoa, etc.) sem alterar o visual do seu banner.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg text-[11px] font-semibold">
            {[
              { id: 'subtle' as const, label: 'Discreto' },
              { id: 'festive' as const, label: 'Bem Festivo' },
            ].map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                disabled={savingTheme}
                onClick={() => handleSaveSiteTheme(currentSiteTheme, lvl.id)}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  currentIntensity === lvl.id
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'auto' as const, label: 'Automático (Segue o Banner)' },
            { id: 'natal' as const, label: 'Natal (Neve + Bolas + Luzes)' },
            { id: 'pascoa' as const, label: 'Páscoa (Ovos + Coelhinho)' },
            { id: 'black-friday' as const, label: 'Black Friday (Brilho Ouro)' },
            { id: 'verao' as const, label: 'Verão (Bolhas + Sol)' },
            { id: 'carnaval' as const, label: 'Carnaval (Confetes)' },
            { id: 'namorados' as const, label: 'Namorados (Corações)' },
            { id: 'none' as const, label: 'Sem Enfeites' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={savingTheme}
              onClick={() => handleSaveSiteTheme(opt.id, currentIntensity)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                currentSiteTheme === opt.id
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Existing Banners List */}
      {banners.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {banners.map((b) => {
            const liveNow = isBannerScheduledNow(b);
            const selected = editing.id === b.id;
            return (
              <div
                key={b.id}
                onClick={() => setEditing({ ...b })}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all bg-white ${
                  selected
                    ? 'border-stone-900 ring-2 ring-stone-900/10'
                    : 'border-stone-200 hover:border-stone-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 truncate">
                      {b.tag || 'Campanha'} · Prioridade #{b.priority}
                    </p>
                    <h4 className="text-sm font-bold text-stone-900 truncate">{b.title}</h4>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                      liveNow
                        ? 'bg-emerald-50 text-emerald-700'
                        : b.active
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {liveNow ? 'No ar' : b.active ? 'Agendado' : 'Pausado'}
                  </span>
                </div>

                {(b.startDate || b.endDate) && (
                  <p className="text-[11px] text-stone-500 font-mono-num flex items-center gap-1 mb-2.5">
                    <Calendar className="w-3 h-3" />
                    {b.startDate ? formatDate(b.startDate) : 'Início livre'} →{' '}
                    {b.endDate ? formatDate(b.endDate) : 'Sem fim'}
                  </p>
                )}

                <div
                  className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleActive(b)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900 px-2 py-1 rounded hover:bg-stone-100"
                  >
                    {b.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {b.active ? 'Pausar' : 'Ativar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(b.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:bg-red-50 px-2 py-1 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Live Preview */}
      <div className="bg-white rounded-xl border border-stone-200 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-stone-700">Prévia em Tempo Real na Loja</span>
          <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setPreviewDevice('desktop')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium ${
                previewDevice === 'desktop' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              Desktop
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice('mobile')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium ${
                previewDevice === 'mobile' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              Mobile
            </button>
          </div>
        </div>

        <div className="flex justify-center bg-stone-100 rounded-xl p-3">
          {(() => {
            const bg = editing.backgroundColor || '#161514';
            const hasImage = Boolean(editing.imageUrl);
            const useSplit =
              hasImage &&
              (editing.layout ? editing.layout === 'split' : editing.align !== 'center');
            const maxAlpha = Math.min(0.92, Math.max(0.25, (editing.overlayOpacity ?? 60) / 100));

            return (
              <div
                className={`relative rounded-xl overflow-hidden transition-all w-full ${
                  previewDevice === 'mobile' ? 'max-w-[360px]' : 'max-w-full'
                } ${
                  useSplit
                    ? previewDevice === 'mobile'
                      ? 'flex flex-col'
                      : 'grid md:grid-cols-12 min-h-[240px]'
                    : 'min-h-[220px] flex items-center'
                }`}
                style={{ backgroundColor: bg }}
              >
                {useSplit ? (
                  <>
                    <div
                      className={`relative overflow-hidden ${
                        previewDevice === 'mobile'
                          ? 'h-44 w-full'
                          : 'order-2 md:col-span-7 min-h-[240px]'
                      }`}
                    >
                      <img
                        src={resolveImageUrl(editing.imageUrl, editing.updatedAt)}
                        alt={editing.title}
                        className="absolute inset-0 w-full h-full object-cover object-center"
                      />
                      {previewDevice !== 'mobile' && (
                        <div
                          className="hidden md:block absolute inset-y-0 left-0 w-20 pointer-events-none"
                          style={{
                            background: `linear-gradient(to right, ${bg} 0%, ${hexToRgba(bg, 0.45)} 45%, transparent 100%)`,
                          }}
                        />
                      )}
                    </div>
                    <div
                      className={`relative z-10 p-6 flex flex-col justify-center items-start text-left ${
                        previewDevice === 'mobile' ? '' : 'order-1 md:col-span-5 sm:p-8'
                      }`}
                      style={{ color: editing.textColor }}
                    >
                      {(editing.tag || editing.discountHighlight) && (
                        <p className="text-[11px] font-semibold uppercase tracking-widest opacity-90 mb-1.5">
                          {[editing.tag, editing.discountHighlight].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      <h3 className="font-display font-bold text-xl sm:text-2xl leading-tight mb-2">
                        {editing.title || 'Título da Campanha'}
                      </h3>
                      {editing.subtitle && (
                        <p className="text-xs opacity-85 mb-4">{editing.subtitle}</p>
                      )}
                      <span
                        className="px-4 py-2 rounded-lg text-xs font-semibold text-stone-950"
                        style={{ backgroundColor: editing.accentColor }}
                      >
                        {editing.buttonText || 'Ver Ofertas'}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    {hasImage && (
                      <img
                        src={resolveImageUrl(editing.imageUrl, editing.updatedAt)}
                        alt={editing.title}
                        className="absolute inset-0 w-full h-full object-cover object-center"
                      />
                    )}
                    {hasImage && (
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            editing.align === 'center'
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
                      className={`relative z-10 w-full p-6 sm:p-10 flex flex-col ${
                        editing.align === 'center' ? 'items-center text-center' : 'items-start text-left'
                      }`}
                      style={{ color: editing.textColor }}
                    >
                      {(editing.tag || editing.discountHighlight) && (
                        <p
                          className="text-[11px] font-semibold uppercase tracking-widest opacity-95 mb-1.5"
                          style={{ textShadow: hasImage ? '0 1px 8px rgba(0,0,0,0.6)' : undefined }}
                        >
                          {[editing.tag, editing.discountHighlight].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      <h3
                        className="font-display font-bold text-xl sm:text-3xl leading-tight mb-2 max-w-xl"
                        style={{ textShadow: hasImage ? '0 2px 14px rgba(0,0,0,0.65)' : undefined }}
                      >
                        {editing.title || 'Título da Campanha'}
                      </h3>
                      {editing.subtitle && (
                        <p
                          className="text-xs sm:text-sm opacity-90 mb-4 max-w-lg"
                          style={{ textShadow: hasImage ? '0 1px 10px rgba(0,0,0,0.65)' : undefined }}
                        >
                          {editing.subtitle}
                        </p>
                      )}
                      <span
                        className="px-4 py-2 rounded-lg text-xs font-semibold text-stone-950"
                        style={{ backgroundColor: editing.accentColor }}
                      >
                        {editing.buttonText || 'Ver Ofertas'}
                      </span>
                    </div>
                  </>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Editor Form */}
      <form
        onSubmit={handleSaveCurrent}
        className="bg-white rounded-xl border border-stone-200 p-5 space-y-5"
      >
        {/* Season Presets */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-stone-700 inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            Modelos Sazonais Prontos (100% editáveis)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(SEASON_PRESETS) as BannerSeasonPreset[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  editing.preset === key
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                }`}
              >
                {SEASON_PRESETS[key].label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Título Principal *
            </label>
            <input
              type="text"
              required
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Destaque (Ex: 30% OFF)
            </label>
            <input
              type="text"
              value={editing.discountHighlight || ''}
              onChange={(e) => setEditing({ ...editing, discountHighlight: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Subtítulo
            </label>
            <input
              type="text"
              value={editing.subtitle}
              onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Tag / Período
            </label>
            <input
              type="text"
              value={editing.tag}
              onChange={(e) => setEditing({ ...editing, tag: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Texto do Botão
            </label>
            <input
              type="text"
              value={editing.buttonText}
              onChange={(e) => setEditing({ ...editing, buttonText: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Ao clicar, filtrar categoria:
            </label>
            <select
              value={editing.targetCategory}
              onChange={(e) => setEditing({ ...editing, targetCategory: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white capitalize"
            >
              <option value="promo">Apenas Promoções</option>
              <option value="all">Todos os Produtos</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  Categoria: {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Estilo da Imagem
            </label>
            <select
              value={editing.layout || (editing.align === 'center' ? 'overlay' : 'split')}
              onChange={(e) =>
                setEditing({ ...editing, layout: e.target.value as 'split' | 'overlay' })
              }
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white"
            >
              <option value="split">Lado a Lado (Imagem 100% nítida)</option>
              <option value="overlay">Fundo c/ Degradê atrás do texto</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Alinhamento do Texto
            </label>
            <select
              value={editing.align}
              onChange={(e) =>
                setEditing({ ...editing, align: e.target.value as 'left' | 'center' })
              }
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white"
            >
              <option value="left">Alinhado à Esquerda</option>
              <option value="center">Centralizado</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Início do Agendamento
            </label>
            <input
              type="date"
              value={editing.startDate || ''}
              onChange={(e) => setEditing({ ...editing, startDate: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg font-mono-num"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Fim do Agendamento
            </label>
            <input
              type="date"
              value={editing.endDate || ''}
              onChange={(e) => setEditing({ ...editing, endDate: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg font-mono-num"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Prioridade (1 = Primeiro)
            </label>
            <input
              type="number"
              min="1"
              value={editing.priority}
              onChange={(e) =>
                setEditing({ ...editing, priority: Math.max(1, Number(e.target.value) || 1) })
              }
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg font-mono-num"
            />
          </div>
        </div>

        {/* Colors & Overlay */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-stone-100">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Cor de Fundo / Scrim
            </label>
            <input
              type="color"
              value={editing.backgroundColor}
              onChange={(e) => setEditing({ ...editing, backgroundColor: e.target.value })}
              className="w-full h-9 rounded-lg border border-stone-200 cursor-pointer"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Cor do Botão
            </label>
            <input
              type="color"
              value={editing.accentColor}
              onChange={(e) => setEditing({ ...editing, accentColor: e.target.value })}
              className="w-full h-9 rounded-lg border border-stone-200 cursor-pointer"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Cor do Texto
            </label>
            <input
              type="color"
              value={editing.textColor}
              onChange={(e) => setEditing({ ...editing, textColor: e.target.value })}
              className="w-full h-9 rounded-lg border border-stone-200 cursor-pointer"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Escurecimento ({editing.overlayOpacity}%)
            </label>
            <input
              type="range"
              min="10"
              max="90"
              value={editing.overlayOpacity}
              onChange={(e) =>
                setEditing({ ...editing, overlayOpacity: Number(e.target.value) })
              }
              className="w-full accent-stone-900 mt-2 cursor-pointer"
            />
          </div>
        </div>

        <ImageUploaderField
          label="Imagem de Fundo do Banner (Opcional)"
          value={editing.imageUrl}
          onChange={(url) => setEditing({ ...editing, imageUrl: url })}
          maxDimension={1200}
          aspectHint="Ideal: 16:9 paisagem"
          onToast={onToast}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-stone-100">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-800 cursor-pointer">
            <input
              type="checkbox"
              checked={editing.active}
              onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
              className="w-4 h-4 accent-stone-900"
            />
            Banner ativo na vitrine (respeitando datas agendadas)
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Publicando...' : 'Salvar e Publicar Banner'}
          </button>
        </div>
      </form>
    </div>
  );
};
