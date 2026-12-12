import { useState } from 'react';
import { Box } from 'lucide-react';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

function resolveAssetSrc(src?: string): string | undefined {
  if (!src) return src;
  if (src.startsWith('/src/assets/')) {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    return `${base}${src}`;
  }
  return src;
}

export function SafeImage({ src, alt, className = '', fallbackLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = resolveAssetSrc(src);

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#EBEBE4] dark:bg-[#222220] text-neutral-500 dark:text-neutral-400 select-none ${className}`}
        aria-label={alt}
      >
        <Box className="w-7 h-7 stroke-[1.5] text-neutral-400 dark:text-neutral-500 mb-2" />
        <span className="font-ui text-[11px] text-neutral-500 dark:text-neutral-400 px-3 text-center truncate max-w-full">
          {fallbackLabel || 'No preview image'}
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
