import { Globe } from 'lucide-react';
import { SUPPORTED_LANGUAGES, useI18n } from '../lib/i18n';
import type { SupportedLanguage } from '../lib/i18n';

interface LanguageSwitcherProps {
  compact?: boolean;
  variant?: 'storefront' | 'admin';
}

export function LanguageSwitcher({ compact = false, variant = 'storefront' }: LanguageSwitcherProps) {
  const { lang, setLang, t } = useI18n();

  return (
    <label
      className={`inline-flex items-center gap-1.5 rounded-lg border border-[#D8E1D3] bg-white px-2 py-1.5 text-xs font-medium text-[#18291F] hover:border-[#045D2B]/50 transition-colors cursor-pointer min-h-[38px] ${
        variant === 'admin' ? 'shadow-xs' : ''
      }`}
    >
      <Globe className="w-3.5 h-3.5 text-[#045D2B] shrink-0" aria-hidden="true" />
      {!compact && (
        <span className="sr-only sm:not-sr-only text-[11px] text-[#4D6254]">
          {t('lang.switchLabel', 'Language')}:
        </span>
      )}
      <select
        aria-label={t('lang.switchLabel', 'Language')}
        value={lang}
        onChange={(e) => setLang(e.target.value as SupportedLanguage)}
        className="bg-transparent text-xs font-semibold text-[#18291F] focus:outline-none cursor-pointer pr-1"
      >
        {SUPPORTED_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {compact ? `${l.shortCode} · ${l.nativeLabel}` : l.nativeLabel}
          </option>
        ))}
      </select>
    </label>
  );
}
