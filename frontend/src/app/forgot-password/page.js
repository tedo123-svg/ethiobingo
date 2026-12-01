'use client';
import { useState } from 'react';
import Link from 'next/link';
import { FaEnvelope } from 'react-icons/fa';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import { useLanguage } from '../../lib/LanguageContext';

export default function ForgotPasswordPage() {
  const { t, lang, changeLang, languages } = useLanguage();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', { email });
      if (res.data.success) {
        setSent(true);
        if (res.data.dev_token) toast(`Dev token: ${res.data.dev_token}`, { duration: 15000, icon: '🔑' });
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Something went wrong');
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 stars-bg">
      <div className="w-full max-w-md">
        <div className="flex justify-center gap-2 mb-4">
          {languages.map(l => (
            <button key={l.code} onClick={() => changeLang(l.code)}
              className={`px-3 py-1 rounded-lg text-sm transition-colors
                ${lang === l.code ? 'bg-gold-500/20 text-gold-400 font-bold' : 'bg-navy-800 text-gray-400 hover:text-white'}`}>
              {l.flag} {l.label}
            </button>
          ))}
        </div>
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-3 mb-4">
            <div className="w-12 h-12 bg-gold-gradient rounded-2xl flex items-center justify-center">
              <span className="text-navy-950 font-black text-lg">EB</span>
            </div>
            <span className="text-gold-gradient font-black text-3xl">ETHIO BINGO</span>
          </Link>
          <h1 className="text-2xl font-bold text-white">{t('auth.forgotPasswordTitle')}</h1>
          <p className="text-gray-400 text-sm mt-1">{t('auth.forgotPasswordSubtitle')}</p>
        </div>
        <div className="card">
          {sent ? (
            <div className="text-center space-y-4">
              <div className="w-16 h-16 bg-green-500/20 rounded-full flex items-center justify-center mx-auto">
                <FaEnvelope className="text-green-400" size={28} />
              </div>
              <p className="text-white font-medium">{t('auth.checkEmail')}</p>
              <p className="text-gray-400 text-sm">
                {t('auth.checkEmailDesc').replace('{email}', email)}
              </p>
              <Link href="/login" className="btn-primary w-full block text-center mt-4">
                {t('auth.backToLogin')}
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="label">{t('auth.email')}</label>
                <div className="relative">
                  <FaEnvelope className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={14} />
                  <input type="email" placeholder={t('auth.emailPlaceholder')}
                    value={email} onChange={(e) => setEmail(e.target.value)}
                    className="input-field pl-9" required />
                </div>
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? t('auth.sending') : t('auth.sendResetLink')}
              </button>
              <div className="text-center">
                <Link href="/login" className="text-sm text-gray-400 hover:text-white">
                  {t('auth.backToLogin')}
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
