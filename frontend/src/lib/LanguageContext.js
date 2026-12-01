'use client';
import { createContext, useContext, useState, useEffect } from 'react';
import en from './translations/en';
import am from './translations/am';
import or from './translations/or';

const translations = { en, am, or };

export const languages = [
  { code: 'en', label: 'EN', flag: '🇬🇧', name: 'English' },
  { code: 'am', label: 'አማ', flag: '🇪🇹', name: 'አማርኛ' },
  { code: 'or', label: 'OM', flag: '🇪🇹', name: 'Afaan Oromoo' },
];

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState('en');

  useEffect(() => {
    const saved = localStorage.getItem('ethio_bingo_lang');
    if (saved && translations[saved]) setLang(saved);
  }, []);

  const changeLang = (code) => {
    if (!translations[code]) return;
    setLang(code);
    localStorage.setItem('ethio_bingo_lang', code);
  };

  // t('auth.signIn') → looks up translations[lang].auth.signIn with fallback to en
  const t = (key) => {
    const keys = key.split('.');
    let val = translations[lang];
    let fallback = translations['en'];
    for (const k of keys) {
      val = val?.[k];
      fallback = fallback?.[k];
    }
    return val ?? fallback ?? key;
  };

  return (
    <LanguageContext.Provider value={{ lang, changeLang, t, languages }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
