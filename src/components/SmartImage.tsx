import React, { useEffect, useRef, useState } from 'react';
import { Package } from 'lucide-react';
import { resolveImageUrl } from '../lib/utils';

interface SmartImageProps {
  src?: string | null;
  version?: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  fallbackLabel?: string;
  eager?: boolean;
  onClick?: () => void;
}

export const SmartImage: React.FC<SmartImageProps> = ({
  src,
  version,
  alt,
  className = '',
  imgClassName = 'w-full h-full object-contain',
  fallbackLabel,
  eager = false,
  onClick,
}) => {
  const resolved = resolveImageUrl(src, version);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const isInlineData = resolved.startsWith('data:') || resolved.startsWith('blob:');

  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(() => {
    if (!resolved) return 'error';
    return isInlineData ? 'loaded' : 'loading';
  });

  useEffect(() => {
    if (!resolved) {
      setStatus('error');
      return;
    }
    if (isInlineData) {
      setStatus('loaded');
      return;
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setStatus('loaded');
      return;
    }
    setStatus('loading');
  }, [resolved, isInlineData]);

  return (
    <div
      onClick={onClick}
      className={`relative overflow-hidden bg-stone-100 flex items-center justify-center ${className}`}
    >
      {resolved && status !== 'error' && (
        <img
          ref={imgRef}
          src={resolved}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('error')}
          className={`${imgClassName} transition-opacity duration-200 ${
            status === 'loaded' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {status === 'loading' && resolved && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-stone-100 via-stone-200/70 to-stone-100 animate-pulse"
        />
      )}

      {status === 'error' && (
        <div className="flex flex-col items-center justify-center gap-1.5 p-4 text-center text-stone-400 select-none">
          <Package className="w-7 h-7 stroke-[1.5]" />
          {fallbackLabel && (
            <span className="text-[11px] font-medium text-stone-500 line-clamp-1 max-w-[140px]">
              {fallbackLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
