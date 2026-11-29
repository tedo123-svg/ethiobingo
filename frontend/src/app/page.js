'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { FaGamepad, FaTrophy, FaShieldAlt, FaCoins, FaArrowRight, FaStar } from 'react-icons/fa';
import useAuthStore from '../store/authStore';
import { PageLoader } from '../components/ui/LoadingSpinner';

const tiers = [
  { name: 'Bronze Bingo', tier: 'bronze', fee: 20, color: '#CD7F32', border: 'border-amber-700/50' },
  { name: 'Silver Bingo', tier: 'silver', fee: 50, color: '#C0C0C0', border: 'border-gray-500/50' },
  { name: 'Gold Bingo',   tier: 'gold',   fee: 100, color: '#FFD700', border: 'border-yellow-500/50' },
  { name: 'Diamond Bingo', tier: 'diamond', fee: 500, color: '#B9F2FF', border: 'border-cyan-500/50' },
];

export default function HomePage() {
  const router = useRouter();
  const { user, isInitialized, initialize } = useAuthStore();

  useEffect(() => {
    initialize();
  }, []);

  useEffect(() => {
    if (isInitialized && user) {
      router.push('/dashboard');
    }
  }, [isInitialized, user]);

  if (!isInitialized) return <PageLoader />;
  if (user) return <PageLoader />;

  return (
    <div className="min-h-screen stars-bg">
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-navy-900 via-navy-900 to-navy-950" />
        <div className="absolute inset-0 opacity-20"
          style={{ backgroundImage: 'radial-gradient(circle at 50% 50%, rgba(251,191,36,0.15) 0%, transparent 70%)' }}
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-20">
          {/* Nav */}
          <nav className="flex items-center justify-between mb-16">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 bg-gold-gradient rounded-xl flex items-center justify-center">
                <span className="text-navy-950 font-black">EB</span>
              </div>
              <span className="text-gold-gradient font-black text-2xl">ETHIO BINGO</span>
            </div>
            <div className="flex items-center gap-3">
              <Link href="/login" className="btn-secondary py-2 px-5 text-sm">Sign In</Link>
              <Link href="/register" className="btn-primary py-2 px-5 text-sm">Get Started</Link>
            </div>
          </nav>

          {/* Hero text */}
          <div className="text-center max-w-4xl mx-auto">
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              <div className="inline-flex items-center gap-2 bg-gold-500/10 border border-gold-500/30 rounded-full px-4 py-2 mb-6">
                <FaStar className="text-gold-400" size={12} />
                <span className="text-gold-400 text-sm font-medium">Ethiopia's Premier Multiplayer Bingo Platform</span>
              </div>

              <h1 className="text-5xl sm:text-7xl font-black mb-6 leading-none">
                <span className="text-white">PLAY BINGO,</span>
                <br />
                <span className="text-gold-gradient">WIN BIG</span>
              </h1>

              <p className="text-gray-400 text-lg sm:text-xl mb-8 max-w-2xl mx-auto leading-relaxed">
                Join thousands of Ethiopian players in real-time multiplayer Bingo. Deposit with local agents, play fair games, and withdraw your winnings instantly.
              </p>

              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <Link href="/register" className="btn-primary text-lg py-4 px-8">
                  Start Playing Free Demo
                </Link>
                <Link href="/login" className="btn-secondary text-lg py-4 px-8">
                  Sign In to Account
                </Link>
              </div>

              <p className="text-xs text-gray-600 mt-4">
                ⚠️ Currently in Demo Mode · 18+ only · Play Responsibly
              </p>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Game Rooms Preview */}
      <section className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-12">
          <h2 className="text-3xl font-black text-white mb-3">4 Exciting Game Rooms</h2>
          <p className="text-gray-400">Choose your entry level and compete with real players</p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {tiers.map((tier, i) => (
            <motion.div
              key={tier.tier}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
              className={`card-gold text-center ${tier.border}`}
            >
              <div
                className="w-14 h-14 rounded-full mx-auto mb-3 flex items-center justify-center text-2xl"
                style={{ background: `${tier.color}20`, border: `2px solid ${tier.color}50` }}
              >
                🎱
              </div>
              <h3 className="font-bold text-white">{tier.name}</h3>
              <div className="text-gold-400 font-black text-xl mt-1">{tier.fee} ETB</div>
              <p className="text-gray-500 text-xs mt-1">Entry Fee</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section className="py-20 bg-navy-900/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                icon: <FaGamepad size={28} />,
                title: 'Real Multiplayer',
                desc: 'Play against real Ethiopian players. All numbers called with cryptographic randomness. Server-validated winners.',
              },
              {
                icon: <FaCoins size={28} />,
                title: 'Ethiopian Birr Wallet',
                desc: 'Deposit through authorized local agents. Instant prize crediting. Withdraw to your bank or mobile money.',
              },
              {
                icon: <FaShieldAlt size={28} />,
                title: 'Secure & Transparent',
                desc: 'Full game audit trail. All odds transparent before joining. Responsible gaming tools built-in.',
              },
              {
                icon: <FaTrophy size={28} />,
                title: 'Real Prizes',
                desc: '85% of every entry fee goes to the prize pool. Winner takes all. Commission clearly displayed.',
              },
            ].map((f) => (
              <div key={f.title} className="card-gold text-center">
                <div className="text-gold-400 flex justify-center mb-4">{f.icon}</div>
                <h3 className="font-bold text-white text-lg mb-2">{f.title}</h3>
                <p className="text-gray-400 text-sm leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 text-center max-w-2xl mx-auto px-4">
        <h2 className="text-4xl font-black text-white mb-4">Ready to Play?</h2>
        <p className="text-gray-400 mb-8">Register in seconds, deposit through an agent, and join your first game.</p>
        <Link href="/register" className="btn-primary text-lg py-4 px-10 inline-flex items-center gap-2">
          Create Free Account <FaArrowRight />
        </Link>
      </section>

      {/* Footer */}
      <footer className="border-t border-navy-800 py-8 text-center text-gray-600 text-xs px-4">
        <p className="mb-2">ETHIO BINGO · Premium Multiplayer Bingo Platform · Ethiopia</p>
        <p>⚠️ This platform operates in Demo Mode. Real-money gaming requires valid gambling licenses.</p>
        <p className="mt-2">18+ only · Play Responsibly · <Link href="/responsible-gaming" className="text-gold-600 hover:text-gold-400">Responsible Gaming</Link></p>
      </footer>
    </div>
  );
}
