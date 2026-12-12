import { useState } from 'react';
import { Box } from 'lucide-react';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({ src, alt, className = '', fallbackLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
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
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
