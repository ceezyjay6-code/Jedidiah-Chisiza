import { useState } from 'react';
import { Globe, Menu, ShoppingBag, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import logoMark from '../assets/brand/logo-triple-f-bildmarke.png';
import { SUPPORTED_LANGUAGES, useI18n } from '../lib/i18n';
import { LanguageSwitcher } from './LanguageSwitcher';

interface HeaderProps {
  cartCount: number;
  onOpenCart: () => void;
  onOpenOrderLookup: () => void;
}

export function Header({
  cartCount,
  onOpenCart,
  onOpenOrderLookup,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { lang, setLang, showFirstVisitSelector, dismissFirstVisitSelector, t } = useI18n();

  const navigateSection = (id: string) => {
    setMobileMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-40 bg-[#F8F7F2]/95 backdrop-blur-sm border-b border-[#D8E1D3]">
      {/* Non-blocking first-visit compact language bar */}
      {showFirstVisitSelector && (
        <div className="bg-[#EEF2EA] border-b border-[#D8E1D3] px-3 sm:px-6 py-1.5">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 font-medium text-[#045D2B] mr-1">
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('lang.promptTitle', 'Choose your language')}:</span>
              </span>
              {SUPPORTED_LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setLang(l.code)}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                    lang === l.code
                      ? 'bg-[#045D2B] text-white'
                      : 'bg-white border border-[#D8E1D3] text-[#18291F] hover:border-[#045D2B]'
                  }`}
                >
                  {l.nativeLabel}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={dismissFirstVisitSelector}
              aria-label="Dismiss language chooser"
              className="text-[11px] text-[#4D6254] hover:text-[#18291F] underline underline-offset-2"
            >
              ×
            </button>
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-5 min-w-0">
        {/* Zone 1: Static Unaltered Triple F Brand Mark + Crisp Mobile-Safe Wordmark */}
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center gap-2 text-left min-w-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#045D2B] rounded min-h-[44px]"
        >
          <img
            src={logoMark}
            alt="Triple F Permaculture Ltd."
            className="h-8 sm:h-9 w-auto object-contain shrink-0"
          />
          <span className="font-display text-sm sm:text-lg font-semibold tracking-tight text-[#045D2B] truncate">
            Triple F Permaculture
          </span>
        </button>

        {/* Zone 2: Direct Commerce Shop Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#18291F]"
        >
          <button
            type="button"
            onClick={() => navigateSection('catalogue')}
            className="hover:text-[#045D2B] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-2 min-h-[44px]"
          >
            {t('nav.shop', 'Shop')}
          </button>
          <button
            type="button"
            onClick={() => navigateSection('farm-box')}
            className="hover:text-[#045D2B] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-2 min-h-[44px]"
          >
            {t('nav.farmBox', 'Farm Box')}
          </button>
          <button
            type="button"
            onClick={() => navigateSection('delivery')}
            className="hover:text-[#045D2B] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-2 min-h-[44px]"
          >
            {t('nav.contact', 'Delivery & Contact')}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenOrderLookup();
            }}
            className="hover:text-[#045D2B] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-2 min-h-[44px]"
          >
            {t('nav.orders', 'My Orders')}
          </button>
        </nav>

        {/* Zone 3: Language Switcher + Primary Basket Action + Mobile Drawer Toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="hidden sm:block">
            <LanguageSwitcher compact />
          </div>

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`${t('nav.basket', 'Basket')} (${cartCount})`}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg bg-[#0A8830] text-white text-xs sm:text-sm font-medium hover:bg-[#045D2B] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#045D2B]"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden xs:inline sm:inline">{t('nav.basket', 'Basket')}</span>
            <motion.span
              key={cartCount}
              initial={{ scale: 0.85, opacity: 0.75 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.18 }}
              className="tabular-nums font-mono text-xs font-semibold"
            >
              {cartCount}
            </motion.span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-[#D8E1D3] bg-white text-[#18291F] hover:bg-[#EEF2EA] transition-colors shrink-0"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="md:hidden border-t border-[#D8E1D3] bg-[#F8F7F2] px-4 py-3 flex flex-col gap-1.5"
          >
            <button
              type="button"
              onClick={() => navigateSection('catalogue')}
              className="text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#18291F] hover:bg-[#EEF2EA] min-h-[44px]"
            >
              {t('nav.shop', 'Shop')}
            </button>
            <button
              type="button"
              onClick={() => navigateSection('farm-box')}
              className="text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#18291F] hover:bg-[#EEF2EA] min-h-[44px]"
            >
              {t('nav.farmBox', 'Farm Box')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenOrderLookup();
              }}
              className="text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#045D2B] hover:bg-[#EEF2EA] min-h-[44px]"
            >
              {t('nav.orders', 'My Orders')}
            </button>
            <button
              type="button"
              onClick={() => navigateSection('contact')}
              className="text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#18291F] hover:bg-[#EEF2EA] min-h-[44px]"
            >
              {t('nav.contact', 'Delivery & Contact')}
            </button>
            <a
              href="https://triplefpermaculture.mw/index.php"
              target="_blank"
              rel="noopener noreferrer"
              className="text-left px-3 py-2.5 rounded-lg text-xs font-medium text-[#4D6254] hover:bg-[#EEF2EA] min-h-[40px] flex items-center"
            >
              triplefpermaculture.mw ↗
            </a>
            <div className="pt-2 border-t border-[#D8E1D3] flex items-center justify-between gap-2 px-1">
              <span className="text-xs font-medium text-[#4D6254]">
                {t('lang.switchLabel', 'Language')}
              </span>
              <LanguageSwitcher compact />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
