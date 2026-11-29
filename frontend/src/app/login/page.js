'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FaPhone, FaLock, FaEye, FaEyeSlash } from 'react-icons/fa';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';
import { PageLoader } from '../../components/ui/LoadingSpinner';

export default function LoginPage() {
  const router = useRouter();
  const { login, user, isLoading, initialize, isInitialized } = useAuthStore();
  const [form, setForm] = useState({ phone_number: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => { initialize(); }, []);
  useEffect(() => { if (isInitialized && user) router.push('/dashboard'); }, [isInitialized, user]);

  if (!isInitialized || user) return <PageLoader />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.phone_number || !form.password) {
      toast.error('Please fill in all fields');
      return;
    }

    const result = await login(form.phone_number, form.password);
    if (result.success) {
      toast.success('Welcome back!');
      router.push('/dashboard');
    } else {
      toast.error(result.message);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 stars-bg">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-3 mb-4">
            <div className="w-12 h-12 bg-gold-gradient rounded-2xl flex items-center justify-center">
              <span className="text-navy-950 font-black text-lg">EB</span>
            </div>
            <span className="text-gold-gradient font-black text-3xl">ETHIO BINGO</span>
          </Link>
          <h1 className="text-2xl font-bold text-white">Welcome Back</h1>
          <p className="text-gray-400 text-sm mt-1">Sign in to your account</p>
        </div>

        {/* Form */}
        <div className="card">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="label">Phone Number</label>
              <div className="relative">
                <FaPhone className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={14} />
                <input
                  type="tel"
                  placeholder="+251 9XX XXX XXXX"
                  value={form.phone_number}
                  onChange={(e) => setForm({ ...form, phone_number: e.target.value })}
                  className="input-field pl-9"
                  required
                />
              </div>
            </div>

            <div>
              <label className="label">Password</label>
              <div className="relative">
                <FaLock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={14} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Your password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="input-field pl-9 pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white"
                >
                  {showPassword ? <FaEyeSlash size={16} /> : <FaEye size={16} />}
                </button>
              </div>
            </div>

            <div className="text-right">
              <Link href="/forgot-password" className="text-xs text-gold-400 hover:text-gold-300">
                Forgot password?
              </Link>
            </div>

            <button type="submit" disabled={isLoading} className="btn-primary w-full">
              {isLoading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-gray-400 text-sm">
              Don't have an account?{' '}
              <Link href="/register" className="text-gold-400 hover:text-gold-300 font-medium">
                Register here
              </Link>
            </p>
          </div>

          {/* Demo credentials */}
          <div className="mt-4 p-3 bg-navy-900 rounded-xl">
            <p className="text-xs text-gray-500 font-medium mb-2">Demo credentials:</p>
            <p className="text-xs text-gray-400">Admin: +251900000000 / Admin@123456</p>
            <p className="text-xs text-gray-400">Agent: +251911000001 / Agent@123456</p>
          </div>
        </div>

        <p className="text-center text-xs text-gray-600 mt-6">
          ⚠️ Demo Mode · 18+ · Play Responsibly
        </p>
      </div>
    </div>
  );
}
