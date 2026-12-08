import React, { useRef, useState } from 'react';
import { Upload, Link2, RefreshCw, CheckCircle2, AlertTriangle, Trash2 } from 'lucide-react';
import { optimizeImageFile, resolveImageUrl } from '../lib/utils';
import { SmartImage } from './SmartImage';

interface ImageUploaderFieldProps {
  label: string;
  value: string;
  onChange: (newValue: string) => void;
  maxDimension?: number;
  aspectHint?: string;
  onToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warn') => void;
}

export const ImageUploaderField: React.FC<ImageUploaderFieldProps> = ({
  label,
  value,
  onChange,
  maxDimension = 900,
  aspectHint,
  onToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [cacheNonce, setCacheNonce] = useState<string>('');
  const [metaInfo, setMetaInfo] = useState<string>('');

  const handleFile = async (file?: File) => {
    if (!file) return;
    setCompressing(true);
    try {
      const res = await optimizeImageFile(file, maxDimension, 0.84);
      onChange(res.dataUrl);
      setMetaInfo(`Otimizada no dispositivo: ${res.width}×${res.height}px · ${res.sizeKB} KB (carregamento instantâneo)`);
      onToast?.('Imagem otimizada e aplicada!', 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Erro ao processar imagem', 'error');
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleForceRefreshUrl = () => {
    if (!value || value.startsWith('data:')) return;
    try {
      const parsed = new URL(value.trim());
      const stamp = String(Date.now());
      parsed.searchParams.set('v', stamp);
      onChange(parsed.toString());
      setCacheNonce(stamp);
      setMetaInfo('Link atualizado com novo parâmetro de cache.');
      onToast?.('Cache do link atualizado!', 'info');
    } catch {
      setCacheNonce(String(Date.now()));
      onToast?.('Informe uma URL HTTP/HTTPS válida.', 'warn');
    }
  };

  const isLocalData = value?.startsWith('data:');

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-stone-700">{label}</label>
        {aspectHint && <span className="text-[11px] text-stone-400">{aspectHint}</span>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={compressing}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          <Upload className="w-3.5 h-3.5" />
          {compressing ? 'Otimizando...' : 'Enviar Foto Rápida'}
        </button>

        {!isLocalData && value && (
          <button
            type="button"
            onClick={handleForceRefreshUrl}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 bg-white text-stone-700 text-xs font-medium hover:bg-stone-50 transition-colors whitespace-nowrap"
            title="Força atualização da foto caso o navegador esteja exibindo cache antigo"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Forçar Atualização
          </button>
        )}

        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setMetaInfo('');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remover
          </button>
        )}
      </div>

      <div className="relative">
        <Link2 className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={isLocalData ? '' : value}
          onChange={(e) => {
            onChange(e.target.value);
            setMetaInfo('');
          }}
          placeholder={
            isLocalData
              ? 'Foto rápida salva internamente (cole um link apenas se desejar substituir)'
              : 'Ou cole o link externo da imagem (https://...)'
          }
          className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-stone-200 bg-white text-stone-800 focus:outline-none focus:border-amber-600"
        />
      </div>

      {value && (
        <div className="flex items-center gap-3 p-2.5 rounded-xl border border-stone-200 bg-stone-50">
          <SmartImage
            src={resolveImageUrl(value, cacheNonce)}
            alt="Prévia"
            className="w-16 h-16 rounded-lg border border-stone-200 shrink-0 bg-white"
            imgClassName="w-full h-full object-contain p-1"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-medium">
              {isLocalData ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="text-emerald-700 truncate">Foto em cache instantâneo</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="text-stone-600 truncate">Link externo (use "Enviar Foto" para carregar sem atrasos)</span>
                </>
              )}
            </div>
            {metaInfo && <p className="text-[11px] text-stone-500">{metaInfo}</p>}
          </div>
        </div>
      )}
    </div>
  );
};
