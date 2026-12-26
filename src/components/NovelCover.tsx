import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { platform } from '../platform';
import { pluginLoader } from '../plugins/loader';
import { useAppStore } from '../app/store';

interface NovelCoverProps {
  src?: string;
  title: string;
  pluginId?: string;
  className?: string;
}

export function NovelCover({ src, title, pluginId, className = '' }: NovelCoverProps) {
  const [failed, setFailed] = useState(false);
  const proxyBaseUrl = useAppStore((s) => s.settings.advanced.proxyBaseUrl);

  const imgHeaders = pluginId ? pluginLoader.getCachedImageHeaders(pluginId) : undefined;
  const resolvedSrc =
    src && !failed
      ? platform.getProxyImageUrl(src, imgHeaders, proxyBaseUrl)
      : '';

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`flex aspect-[2/3] w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-lg border border-slate-200 bg-gradient-to-br from-slate-100 to-slate-200 p-3 text-center text-slate-500 dark:border-slate-800 dark:from-slate-800 dark:to-slate-900 dark:text-slate-400 ${className}`}
        aria-label={`Cover placeholder for ${title}`}
      >
        <BookOpen className="h-6 w-6 opacity-60" aria-hidden="true" />
        <span className="line-clamp-3 text-xs font-medium leading-snug text-slate-700 dark:text-slate-300">
          {title}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`aspect-[2/3] w-full overflow-hidden rounded-lg border border-slate-200/90 bg-slate-100 shadow-xs transition-shadow group-hover:shadow-md dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      <img
        src={resolvedSrc}
        alt={`Cover of ${title}`}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
      />
    </div>
  );
}
