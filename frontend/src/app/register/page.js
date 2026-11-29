'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FaUser, FaPhone, FaEnvelope, FaLock, FaEye, FaEyeSlash } from 'react-icons/fa';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';
import { PageLoader } from '../../components/ui/LoadingSpinner';

export default function RegisterPage() {
  const router = useRouter();
  const { register, user, isLoading, initialize, isInitialized } = useAuthStore();
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    phone_number: '',
    email: '',
    password: '',
  });

  useEffect(() => { initialize(); }, []);
  useEffect(() => { if (isInitialized && user) router.push('/dashboard'); }, [isInitialized, user]);

  if (!isInitialized || user) return <PageLoader />;

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.full_name || !form.phone_number || !form.email || !form.password) {
      toast.error('Please fill in all fields');
      return;
    }

    if (form.password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }

    const result = await register(form);
    if (result.success) {
      toast.success('Welcome to ETHIO BINGO! 🎉');
      router.push('/dashboard');
    } else {
      toast.error(result.message);
    }
  };

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  return (
    <div className="min-h-screen flex items-center justify-center p-4 stars-bg">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-3 mb-4">
            <div className="w-12 h-12 bg-gold-gradient rounded-2xl flex items-center justify-center">
              <span className="text-navy-950 font-black text-lg">EB</span>
            </div>
            <span className="text-gold-gradient font-black text-3xl">ETHIO BINGO</span>
          </Link>
          <h1 className="text-2xl font-bold text-white">Create Account</h1>
          <p className="text-gray-400 text-sm mt-1">Join thousands of Ethiopian Bingo players</p>
        </div>

        <div className="card">
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name */}
            <div>
              <label className="label">Full Name</label>
              <div className="relative">
                <FaUser className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={14} />
                <input
                  type="text" placeholder="Your full name"
                  value={form.full_name} onChange={update('full_name')}
                  className="input-field pl-9" required
                />
              </div>
            </div>

            {/* Phone Number */}
            <div>
              <label className="label">Phone Number</label>
              <div className="relative">
                <FaPhone className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={14} />
                <input
                  type="tel" placeholder="+251 9XX XXX XXXX"
                  value={form.phone_number} onChange={update('phone_number')}
                  className="input-field pl-9" required
                />
              </div>
            </div>

            {/* Email */}
            <div>
              <label className="label">Email Address</label>
              <div className="relative">
                <FaEnvelope className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={14} />
                <input
                  type="email" placeholder="you@example.com"
                  value={form.email} onChange={update('email')}
                  className="input-field pl-9" required
                />
              </div>
              <p className="text-xs text-gray-500 mt-1">Used for password recovery</p>
            </div>

            {/* Password */}
            <div>
              <label className="label">Password</label>
              <div className="relative">
                <FaLock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={14} />
                <input
                  type={showPassword ? 'text' : 'password'} placeholder="At least 8 characters"
                  value={form.password} onChange={update('password')}
                  className="input-field pl-9 pr-10" minLength={8} required
                />
                <button type="button" onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white">
                  {showPassword ? <FaEyeSlash size={16} /> : <FaEye size={16} />}
                </button>
              </div>
            </div>

            {/* Disclaimer */}
            <div className="bg-navy-900 rounded-xl p-3">
              <p className="text-xs text-gray-400">
                ✓ I confirm I am 18 or older<br />
                ✓ I agree to the Terms of Service<br />
                ✓ I understand this is a Demo platform (no real money)
              </p>
            </div>

            <button type="submit" disabled={isLoading} className="btn-primary w-full">
              {isLoading ? 'Creating account...' : 'Create Account'}
            </button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-gray-400 text-sm">
              Already have an account?{' '}
              <Link href="/login" className="text-gold-400 hover:text-gold-300 font-medium">Sign in</Link>
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-gray-600 mt-6">
          ⚠️ Demo Mode · 18+ only · Gamble Responsibly
        </p>
      </div>
    </div>
  );
}
