import type { FC } from 'react';

interface LogoProps {
  variant?: 'light' | 'dark' | 'emblem-only' | 'full';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showSubtitle?: boolean;
  className?: string;
}

export const Logo: FC<LogoProps> = ({
  variant = 'dark',
  size = 'md',
  showSubtitle = false,
  className = '',
}) => {
  const isLight = variant === 'light';

  // Dimension mapping for the emblem
  const iconDimensions = {
    sm: 'w-8 h-8 sm:w-9 sm:h-9',
    md: 'w-8 h-8 sm:w-11 sm:h-11',
    lg: 'w-12 h-12 sm:w-16 sm:h-16',
    xl: 'w-20 h-20 sm:w-28 sm:h-28',
  };

  const textSizes = {
    sm: { en: 'text-lg font-black tracking-tight', sub: 'text-[10px]' },
    md: { en: 'text-xl sm:text-2xl font-black tracking-tight', sub: 'text-[11px] sm:text-xs' },
    lg: { en: 'text-2xl sm:text-3xl font-black tracking-tight', sub: 'text-xs sm:text-sm' },
    xl: { en: 'text-3xl sm:text-4xl font-black tracking-tight', sub: 'text-sm sm:text-base' },
  };

  if (variant === 'full') {
    return (
      <div className={`relative inline-flex items-center justify-center select-none ${className}`}>
        <img
          src="/logo-full.png"
          alt="شعار وثّق Watheq"
          className={`${size === 'sm' ? 'h-10' : size === 'md' ? 'h-14 sm:h-16' : size === 'lg' ? 'h-20 sm:h-24' : 'h-28 sm:h-36'} object-contain transition-transform duration-300 hover:scale-105`}
        />
      </div>
    );
  }

  if (variant === 'emblem-only') {
    return (
      <div className={`relative inline-flex items-center justify-center select-none ${className}`}>
        <img
          src="/logo-hd.png"
          alt="شعار وثّق"
          className={`${iconDimensions[size]} object-contain drop-shadow-sm transition-transform duration-300 hover:scale-105 ${
            isLight ? 'hidden' : 'dark:hidden'
          }`}
        />
        <img
          src="/logo-dark-hd.png"
          alt="شعار وثّق"
          className={`${iconDimensions[size]} object-contain drop-shadow-sm transition-transform duration-300 hover:scale-105 ${
            isLight ? 'block' : 'hidden dark:block'
          }`}
        />
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-3 select-none ${className}`}>
      {/* High-Definition Logo Icon */}
      <img
        src="/logo-hd.png"
        alt="شعار وثّق"
        className={`${iconDimensions[size]} object-contain drop-shadow-sm transition-transform duration-200 hover:scale-105 ${
          isLight ? 'hidden' : 'dark:hidden'
        }`}
      />
      <img
        src="/logo-dark-hd.png"
        alt="شعار وثّق"
        className={`${iconDimensions[size]} object-contain drop-shadow-sm transition-transform duration-200 hover:scale-105 ${
          isLight ? 'block' : 'hidden dark:block'
        }`}
      />

      {/* Brand Typography: English Watheq prominent & bold */}
      <div className="flex flex-col justify-center leading-none">
        <span
          className={`font-black font-jakarta tracking-tight ${
            textSizes[size].en
          } ${isLight ? 'text-emerald-400' : 'text-[#058B42] dark:text-[#00D685]'}`}
        >
          Watheq
        </span>

        {showSubtitle && (
          <span
            className={`font-medium mt-1 ${textSizes[size].sub} ${
              isLight ? 'text-emerald-300/80' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            نظام إدارة الديون والتوثيق
          </span>
        )}
      </div>
    </div>
  );
};
