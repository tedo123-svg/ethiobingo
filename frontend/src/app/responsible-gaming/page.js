'use client';
import Link from 'next/link';
import { FaShieldAlt, FaClock, FaBan, FaArrowLeft } from 'react-icons/fa';

export default function ResponsibleGamingPage() {
  return (
    <div className="min-h-screen stars-bg py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <Link href="/" className="text-gray-400 hover:text-white text-sm inline-flex items-center gap-2 mb-6">
          <FaArrowLeft size={12} /> Back to Home
        </Link>

        <div className="card space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-gold-gradient rounded-2xl flex items-center justify-center">
              <FaShieldAlt className="text-navy-950" size={22} />
            </div>
            <div>
              <h1 className="text-3xl font-black text-white">Responsible Gaming</h1>
              <p className="text-gray-400 text-sm">18+ Only · Play Within Your Limits</p>
            </div>
          </div>

          <div className="bg-amber-950/40 border border-amber-700/50 rounded-xl p-4">
            <p className="text-amber-300 text-sm font-medium">Demo Mode Notice</p>
            <p className="text-amber-400/80 text-xs mt-1">
              ETHIO BINGO currently operates in demo mode. No real-money transactions are processed.
            </p>
          </div>

          <div className="space-y-4 text-gray-300 text-sm leading-relaxed">
            <section>
              <h2 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
                <FaClock className="text-gold-400" /> Stay in Control
              </h2>
              <p>
                Bingo should always remain a fun form of entertainment. Never spend more time or funds than you can comfortably afford, and avoid chasing losses.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
                <FaBan className="text-red-400" /> Self-Exclusion
              </h2>
              <p>
                If you ever feel you need a break from playing, you can activate temporary self-exclusion (from 1 day up to 1 year) directly from your{' '}
                <Link href="/profile" className="text-gold-400 hover:underline">Profile</Link> page.
              </p>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
