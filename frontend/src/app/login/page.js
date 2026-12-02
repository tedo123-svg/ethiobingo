'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FaPhone, FaLock, FaEye, FaEyeSlash } from 'react-icons/fa';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';
import { PageLoader } from '../../components/ui/LoadingSpinner';
import { useLanguage } from '../../lib/LanguageContext';

export default function LoginPage() {
  const router = useRouter();
  const { login, user, isLoading, initialize, isInitialized } = useAuthStore();
  const { t, lang, changeLang, languages } = useLanguage();
  const [form, setForm] = useState({ phone_number: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => { initialize(); }, []);
  useEffect(() => {
    if (isInitialized && user) {
      router.push(['admin', 'superadmin'].includes(user.role) ? '/admin' : '/dashboard');
    }
  }, [isInitialized, user]);

  if (!isInitialized || user) return <PageLoader />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.phone_number || !form.password) {
      toast.error(t('auth.phonePlaceholder'));
      return;
    }
    const result = await login(form.phone_number, form.password);
    if (result.success) {
      toast.success(t('auth.welcomeBack'));
      const loggedInUser = useAuthStore.getState().user;
      router.push(['admin', 'superadmin'].includes(loggedInUser?.role) ? '/admin' : '/dashboard');
    } else {
      toast.error(result.message);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 stars-bg">
      <div className="w-full max-w-md">
        {/* Language switcher */}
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
            <span className="text-gold-gradient font-black text-3xl">HahuBingo</span>
          </Link>
          <h1 className="text-2xl font-bold text-white">{t('auth.welcomeBack')}</h1>
          <p className="text-gray-400 text-sm mt-1">{t('auth.signInAccount')}</p>
        </div>

        <div className="card">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="label">{t('auth.phoneNumber')}</label>
              <div className="relative">
                <FaPhone className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={14} />
                <input type="tel" placeholder={t('auth.phonePlaceholder')}
                  value={form.phone_number}
                  onChange={(e) => setForm({ ...form, phone_number: e.target.value })}
                  className="input-field pl-9" required />
              </div>
            </div>

            <div>
              <label className="label">{t('auth.password')}</label>
              <div className="relative">
                <FaLock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={14} />
                <input type={showPassword ? 'text' : 'password'} placeholder={t('auth.passwordPlaceholder')}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="input-field pl-9 pr-10" required />
                <button type="button" onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white">
                  {showPassword ? <FaEyeSlash size={16} /> : <FaEye size={16} />}
                </button>
              </div>
            </div>

            <div className="text-right">
              <Link href="/forgot-password" className="text-xs text-gold-400 hover:text-gold-300">
                {t('auth.forgotPassword')}
              </Link>
            </div>

            <button type="submit" disabled={isLoading} className="btn-primary w-full">
              {isLoading ? t('auth.signingIn') : t('auth.signIn')}
            </button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-gray-400 text-sm">
              {t('auth.noAccount')}{' '}
              <Link href="/register" className="text-gold-400 hover:text-gold-300 font-medium">
                {t('auth.registerHere')}
              </Link>
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-gray-600 mt-6">{t('demoMode')}</p>
      </div>
    </div>
  );
}

