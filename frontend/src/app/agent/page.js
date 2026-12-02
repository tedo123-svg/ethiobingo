'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  FaCheck, FaTimes, FaShieldAlt, FaCoins, FaClock,
  FaFilePdf, FaExternalLinkAlt, FaImage, FaArrowDown, FaArrowUp
} from 'react-icons/fa';
import toast from 'react-hot-toast';
import { formatDistanceToNow } from 'date-fns';
import useAuthStore from '../../store/authStore';
import Navbar from '../../components/layout/Navbar';
import Modal from '../../components/ui/Modal';
import api from '../../lib/api';
import { getApiUrl } from '../../lib/config';
import { PageLoader } from '../../components/ui/LoadingSpinner';

export default function AgentPage() {
  const router = useRouter();
  const { user, isInitialized, initialize } = useAuthStore();

  const [tab, setTab] = useState('deposits'); // 'deposits' | 'withdrawals'
  const [pending, setPending] = useState([]);
  const [pendingWithdrawals, setPendingWithdrawals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reviewModal, setReviewModal] = useState(null); // deposit object
  const [action, setAction] = useState('approve');
  const [rejectionReason, setRejectionReason] = useState('');
  const [withdrawModal, setWithdrawModal] = useState(null); // withdrawal object
  const [withdrawAction, setWithdrawAction] = useState('complete'); // 'complete' | 'approve' | 'reject'
  const [txReference, setTxReference] = useState('');
  const [withdrawRejectionReason, setWithdrawRejectionReason] = useState('');
  const [processing, setProcessing] = useState(false);
  const [stats, setStats] = useState(null);
  const [withdrawStats, setWithdrawStats] = useState(null);
  const API_URL = getApiUrl();

  useEffect(() => { initialize(); }, []);
  useEffect(() => {
    if (!isInitialized) return;
    if (!user) { router.push('/login'); return; }
    if (!['agent', 'admin', 'superadmin'].includes(user.role)) {
      router.push('/dashboard'); return;
    }
    loadAll();
  }, [isInitialized, user]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [pendingRes, statsRes, wPendingRes, wStatsRes] = await Promise.all([
        api.get('/deposits/agent/pending'),
        api.get('/deposits/agent/stats'),
        api.get('/withdrawals/agent/pending'),
        api.get('/withdrawals/agent/stats'),
      ]);
      if (pendingRes.data.success) setPending(pendingRes.data.data);
      if (statsRes.data.success) setStats(statsRes.data.data);
      if (wPendingRes.data.success) setPendingWithdrawals(wPendingRes.data.data);
      if (wStatsRes.data.success) setWithdrawStats(wStatsRes.data.data);
    } catch (err) {
      toast.error('Failed to load agent requests');
    } finally {
      setLoading(false);
    }
  };

  const handleReview = async () => {
    if (!reviewModal) return;
    if (action === 'reject' && !rejectionReason.trim()) {
      toast.error('Please provide a rejection reason'); return;
    }
    setProcessing(true);
    try {
      const res = await api.patch(`/deposits/${reviewModal.id}/review`, {
        action,
        rejection_reason: rejectionReason,
      });
      if (res.data.success) {
        toast.success(action === 'approve' ? '✅ Deposit approved & wallet credited!' : '❌ Deposit rejected');
        setReviewModal(null);
        setRejectionReason('');
        loadAll();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to process deposit');
    } finally {
      setProcessing(false);
    }
  };

  const handleWithdrawalProcess = async () => {
    if (!withdrawModal) return;
    if (withdrawAction === 'reject' && !withdrawRejectionReason.trim()) {
      toast.error('Please provide a rejection reason'); return;
    }
    setProcessing(true);
    try {
      const res = await api.patch(`/withdrawals/${withdrawModal.id}/process`, {
        action: withdrawAction,
        transaction_reference: txReference.trim() || undefined,
        rejection_reason: withdrawRejectionReason.trim() || undefined,
      });
      if (res.data.success) {
        const msgMap = {
          complete: '✅ Withdrawal paid out & completed!',
          approve: '⏳ Withdrawal marked as approved',
          reject: '❌ Withdrawal rejected & funds returned to player',
        };
        toast.success(msgMap[withdrawAction] || 'Withdrawal updated');
        setWithdrawModal(null);
        setTxReference('');
        setWithdrawRejectionReason('');
        loadAll();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to process withdrawal');
    } finally {
      setProcessing(false);
    }
  };

  if (!isInitialized || !user) return <PageLoader />;
  if (loading) return <><Navbar /><PageLoader /></>;

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <div className="w-10 h-10 bg-blue-900/50 border border-blue-700/50 rounded-xl flex items-center justify-center">
            <FaShieldAlt className="text-blue-400" />
          </div>
          <div>
            <h1 className="text-3xl font-black text-white">Agent Panel</h1>
            <p className="text-gray-500 text-sm">Review player deposits and process withdrawal payouts</p>
          </div>
        </div>

        {/* Important notice */}
        <div className="bg-amber-950/40 border border-amber-700/50 rounded-2xl p-4 mb-8">
          <p className="text-amber-300 text-sm font-medium">⚠️ Agent Responsibility</p>
          <p className="text-amber-400/80 text-xs mt-1">
            Only approve a deposit after confirming payment in your TeleBirr account, and only mark a withdrawal complete
            after sending the payout from your balance to the player&apos;s TeleBirr account.
          </p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="card-gold text-center">
            <FaClock className="text-yellow-400 mx-auto mb-2" size={20} />
            <p className="text-2xl font-black text-white">{pending.length + pendingWithdrawals.length}</p>
            <p className="text-sm text-gray-400">Pending Requests</p>
            <p className="text-xs text-gray-500 mt-0.5">{pending.length} dep · {pendingWithdrawals.length} wit</p>
          </div>
          <div className="card-gold text-center">
            <FaArrowDown className="text-green-400 mx-auto mb-2" size={20} />
            <p className="text-2xl font-black text-green-400">
              {withdrawStats ? `${parseFloat(withdrawStats.total_deposited || 0).toFixed(0)} ETB` : (stats ? `${parseFloat(stats.total_processed || 0).toFixed(0)} ETB` : '—')}
            </p>
            <p className="text-sm text-gray-400">Total Deposited</p>
            <p className="text-xs text-gray-500 mt-0.5">{stats ? `${stats.approved_today} approved today` : '—'}</p>
          </div>
          <div className="card-gold text-center">
            <FaArrowUp className="text-red-400 mx-auto mb-2" size={20} />
            <p className="text-2xl font-black text-red-400">
              {withdrawStats ? `${parseFloat(withdrawStats.total_withdrawn || 0).toFixed(0)} ETB` : '—'}
            </p>
            <p className="text-sm text-gray-400">Total Withdrawn</p>
            <p className="text-xs text-gray-500 mt-0.5">{withdrawStats ? `${withdrawStats.completed_today} paid today` : '—'}</p>
          </div>
          <div className="card-gold text-center">
            <FaCoins className="text-gold-400 mx-auto mb-2" size={20} />
            <p className="text-2xl font-black text-gold-400">
              {withdrawStats ? `${parseFloat(withdrawStats.net_balance || 0).toFixed(0)} ETB` : '—'}
            </p>
            <p className="text-sm text-gray-400">Cash on Hand (Net)</p>
            <p className="text-xs text-gray-500 mt-0.5">Deposited − Withdrawn</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-6 bg-navy-900 p-1 rounded-2xl w-fit">
          <button
            onClick={() => setTab('deposits')}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-all flex items-center gap-2
              ${tab === 'deposits' ? 'bg-gold-gradient text-navy-950 font-bold' : 'text-gray-400 hover:text-white'}`}
          >
            Pending Deposits
            {pending.length > 0 && (
              <span className={`text-xs px-2 py-0.5 rounded-full ${tab === 'deposits' ? 'bg-navy-950/20 text-navy-950' : 'bg-yellow-900/50 text-yellow-400'}`}>
                {pending.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setTab('withdrawals')}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-all flex items-center gap-2
              ${tab === 'withdrawals' ? 'bg-gold-gradient text-navy-950 font-bold' : 'text-gray-400 hover:text-white'}`}
          >
            Pending Withdrawals
            {pendingWithdrawals.length > 0 && (
              <span className={`text-xs px-2 py-0.5 rounded-full ${tab === 'withdrawals' ? 'bg-navy-950/20 text-navy-950' : 'bg-orange-900/50 text-orange-400'}`}>
                {pendingWithdrawals.length}
              </span>
            )}
          </button>
        </div>

        {/* Pending deposits */}
        {tab === 'deposits' && (
        <div className="card">
          <h2 className="text-lg font-bold text-white mb-5">
            Pending Deposit Requests
            {pending.length > 0 && (
              <span className="ml-2 bg-yellow-900/50 text-yellow-400 text-xs px-2 py-0.5 rounded-full">
                {pending.length}
              </span>
            )}
          </h2>

          {pending.length === 0 ? (
            <div className="text-center py-16">
              <FaCheck className="text-green-700 mx-auto mb-3" size={40} />
              <p className="text-gray-500 font-medium">No pending deposits</p>
              <p className="text-gray-600 text-sm mt-1">All caught up! Check back later.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pending.map((dep) => (
                <div key={dep.id}
                  className="bg-navy-900 border border-navy-700 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <p className="font-bold text-white">{dep.player_name}</p>
                      <span className="text-xs text-gray-500 font-mono bg-navy-800 px-2 py-0.5 rounded">
                        {dep.player_id}
                      </span>
                    </div>
                    <p className="text-sm text-gray-400">{dep.player_phone}</p>
                    <p className="text-xs text-gray-600 mt-1">
                      Requested {formatDistanceToNow(new Date(dep.created_at), { addSuffix: true })}
                    </p>
                    {dep.payment_reference && (
                      <p className="text-xs mt-1">
                        Reference: <span className="text-gold-400 font-mono">{dep.payment_reference}</span>
                      </p>
                    )}
                    {dep.receipt_url ? (
                      <div className="mt-2 flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => { setReviewModal(dep); setAction('approve'); }}
                          className="text-xs inline-flex items-center gap-1.5 text-blue-300 bg-blue-900/40 hover:bg-blue-900/70 border border-blue-700/50 px-3 py-1 rounded-full transition-colors font-medium"
                        >
                          {dep.receipt_url.toLowerCase().endsWith('.pdf') ? <FaFilePdf size={11} /> : <FaImage size={11} />}
                          Check Receipt
                        </button>
                        <a
                          href={`${API_URL}${dep.receipt_url}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs inline-flex items-center gap-1 text-gold-400 hover:underline"
                        >
                          Open File <FaExternalLinkAlt size={9} />
                        </a>
                      </div>
                    ) : (
                      <p className="text-xs text-gray-600 mt-1">No receipt uploaded</p>
                    )}
                  </div>

                  <div className="text-right">
                    <p className="text-2xl font-black text-gold-400">{parseFloat(dep.amount).toFixed(2)}</p>
                    <p className="text-xs text-gray-500">ETB · {dep.payment_method}</p>
                  </div>

                  <div className="flex gap-2 w-full sm:w-auto">
                    <button
                      onClick={() => { setReviewModal(dep); setAction('approve'); }}
                      className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-green-900/40 text-green-400
                                 border border-green-700/50 px-4 py-2 rounded-xl hover:bg-green-900/70 transition-colors text-sm font-medium">
                      <FaCheck size={12} /> Approve
                    </button>
                    <button
                      onClick={() => { setReviewModal(dep); setAction('reject'); }}
                      className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-red-900/40 text-red-400
                                 border border-red-700/50 px-4 py-2 rounded-xl hover:bg-red-900/70 transition-colors text-sm font-medium">
                      <FaTimes size={12} /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        )}

        {/* Pending withdrawals */}
        {tab === 'withdrawals' && (
          <div className="card">
            <h2 className="text-lg font-bold text-white mb-5">
              Pending Withdrawal Requests
              {pendingWithdrawals.length > 0 && (
                <span className="ml-2 bg-orange-900/50 text-orange-400 text-xs px-2 py-0.5 rounded-full">
                  {pendingWithdrawals.length}
                </span>
              )}
            </h2>

            {pendingWithdrawals.length === 0 ? (
              <div className="text-center py-16">
                <FaCheck className="text-green-700 mx-auto mb-3" size={40} />
                <p className="text-gray-500 font-medium">No pending withdrawals</p>
                <p className="text-gray-600 text-sm mt-1">All withdrawal payouts are caught up.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {pendingWithdrawals.map((w) => (
                  <div key={w.id}
                    className="bg-navy-900 border border-navy-700 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <p className="font-bold text-white">{w.player_name}</p>
                        <span className="text-xs text-gray-500 font-mono bg-navy-800 px-2 py-0.5 rounded">
                          {w.player_id}
                        </span>
                        <span className={`status-badge status-${w.status}`}>{w.status}</span>
                      </div>
                      <p className="text-sm text-gold-400 font-medium">
                        Send to {w.payment_method}: <span className="text-white font-bold">{w.payment_account}</span>
                        {w.account_name && <span className="text-gray-400 font-normal"> ({w.account_name})</span>}
                      </p>
                      <p className="text-xs text-gray-500 mt-1">
                        Player phone: {w.player_phone} · Requested {formatDistanceToNow(new Date(w.created_at), { addSuffix: true })}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-2xl font-black text-red-400">{parseFloat(w.amount).toFixed(2)}</p>
                      <p className="text-xs text-gray-500">ETB · Payout</p>
                    </div>

                    <div className="flex gap-2 w-full sm:w-auto">
                      <button
                        onClick={() => { setWithdrawModal(w); setWithdrawAction('complete'); setTxReference(''); }}
                        className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-green-900/40 text-green-400
                                   border border-green-700/50 px-4 py-2 rounded-xl hover:bg-green-900/70 transition-colors text-sm font-medium">
                        <FaCheck size={12} /> Pay &amp; Complete
                      </button>
                      <button
                        onClick={() => { setWithdrawModal(w); setWithdrawAction('reject'); setWithdrawRejectionReason(''); }}
                        className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-red-900/40 text-red-400
                                   border border-red-700/50 px-4 py-2 rounded-xl hover:bg-red-900/70 transition-colors text-sm font-medium">
                        <FaTimes size={12} /> Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Review modal */}
      <Modal
        isOpen={!!reviewModal}
        onClose={() => { setReviewModal(null); setRejectionReason(''); }}
        title="Review Deposit Request"
        maxWidth="max-w-xl"
      >
        {reviewModal && (
          <div className="space-y-5">
            {/* Summary */}
            <div className="bg-navy-900 rounded-xl p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-gray-400 text-sm">Player</span>
                <span className="text-white font-medium text-sm">{reviewModal.player_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400 text-sm">Player ID</span>
                <span className="text-white font-mono text-sm">{reviewModal.player_id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400 text-sm">Amount</span>
                <span className="text-gold-400 font-black text-lg">{parseFloat(reviewModal.amount).toFixed(2)} ETB</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400 text-sm">Method</span>
                <span className="text-white text-sm">{reviewModal.payment_method}</span>
              </div>
              {reviewModal.payment_reference && (
                <div className="flex justify-between">
                  <span className="text-gray-400 text-sm">Reference</span>
                  <span className="text-gold-400 font-mono text-sm">{reviewModal.payment_reference}</span>
                </div>
              )}
            </div>

            {/* Uploaded Receipt Preview */}
            {reviewModal.receipt_url ? (
              <div className="bg-navy-900 border border-navy-700 rounded-xl p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">Payment Receipt</span>
                  <a
                    href={`${API_URL}${reviewModal.receipt_url}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-gold-400 hover:underline"
                  >
                    Open in new tab <FaExternalLinkAlt size={10} />
                  </a>
                </div>
                {reviewModal.receipt_url.toLowerCase().endsWith('.pdf') ? (
                  <div className="space-y-2">
                    <iframe
                      src={`${API_URL}${reviewModal.receipt_url}`}
                      title="PDF Receipt Preview"
                      className="w-full h-72 rounded-lg bg-white border border-navy-700"
                    />
                    <a
                      href={`${API_URL}${reviewModal.receipt_url}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 py-2 rounded-lg bg-navy-800 border border-red-700/40 text-red-300 hover:bg-navy-700 transition-colors text-xs font-medium"
                    >
                      <FaFilePdf size={14} /> Open PDF in Full Window
                    </a>
                  </div>
                ) : (
                  <a href={`${API_URL}${reviewModal.receipt_url}`} target="_blank" rel="noopener noreferrer">
                    <img
                      src={`${API_URL}${reviewModal.receipt_url}`}
                      alt="Payment receipt"
                      className="w-full max-h-72 object-contain rounded-lg bg-navy-950 border border-navy-700"
                    />
                  </a>
                )}
              </div>
            ) : (
              <p className="text-xs text-gray-500 text-center">No receipt file uploaded with this request.</p>
            )}

            {/* Action toggle */}
            <div className="flex gap-3">
              <button
                onClick={() => setAction('approve')}
                className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all
                  ${action === 'approve' ? 'bg-green-600 text-white' : 'bg-navy-900 text-gray-400 border border-navy-700'}`}>
                ✅ Approve
              </button>
              <button
                onClick={() => setAction('reject')}
                className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all
                  ${action === 'reject' ? 'bg-red-600 text-white' : 'bg-navy-900 text-gray-400 border border-navy-700'}`}>
                ❌ Reject
              </button>
            </div>

            {action === 'approve' && (
              <div className="bg-green-950/30 border border-green-800/50 rounded-xl p-3">
                <p className="text-green-300 text-sm">
                  By approving, you confirm that <strong>{parseFloat(reviewModal.amount).toFixed(2)} ETB</strong> was
                  received in your payment account from this player. The funds will be credited to their wallet immediately.
                </p>
              </div>
            )}

            {action === 'reject' && (
              <div>
                <label className="label">Rejection Reason <span className="text-red-400">*</span></label>
                <textarea
                  rows={3}
                  placeholder="e.g. Payment not received, incorrect amount, duplicate request…"
                  value={rejectionReason}
                  onChange={e => setRejectionReason(e.target.value)}
                  className="input-field resize-none"
                />
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => { setReviewModal(null); setRejectionReason(''); }}
                className="btn-secondary flex-1">
                Cancel
              </button>
              <button
                onClick={handleReview}
                disabled={processing}
                className={`flex-1 font-bold py-3 px-6 rounded-xl transition-all disabled:opacity-50
                  ${action === 'approve' ? 'bg-green-600 hover:bg-green-500 text-white' : 'bg-red-600 hover:bg-red-500 text-white'}`}>
                {processing ? 'Processing…' : action === 'approve' ? 'Confirm Approval' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Withdrawal process modal */}
      <Modal
        isOpen={!!withdrawModal}
        onClose={() => { setWithdrawModal(null); setTxReference(''); setWithdrawRejectionReason(''); }}
        title="Process Withdrawal Request"
        maxWidth="max-w-xl"
      >
        {withdrawModal && (
          <div className="space-y-5">
            <div className="bg-navy-900 rounded-xl p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-gray-400 text-sm">Player</span>
                <span className="text-white font-medium text-sm">{withdrawModal.player_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400 text-sm">Player ID</span>
                <span className="text-white font-mono text-sm">{withdrawModal.player_id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400 text-sm">Amount to Send</span>
                <span className="text-red-400 font-black text-lg">{parseFloat(withdrawModal.amount).toFixed(2)} ETB</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400 text-sm">Send To ({withdrawModal.payment_method})</span>
                <span className="text-gold-400 font-bold text-sm">{withdrawModal.payment_account}</span>
              </div>
              {withdrawModal.account_name && (
                <div className="flex justify-between">
                  <span className="text-gray-400 text-sm">Account Name</span>
                  <span className="text-white text-sm">{withdrawModal.account_name}</span>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setWithdrawAction('complete')}
                className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all
                  ${withdrawAction === 'complete' ? 'bg-green-600 text-white' : 'bg-navy-900 text-gray-400 border border-navy-700'}`}>
                ✅ Pay &amp; Complete
              </button>
              {withdrawModal.status === 'pending' && (
                <button
                  onClick={() => setWithdrawAction('approve')}
                  className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all
                    ${withdrawAction === 'approve' ? 'bg-blue-600 text-white' : 'bg-navy-900 text-gray-400 border border-navy-700'}`}>
                  ⏳ Approve
                </button>
              )}
              <button
                onClick={() => setWithdrawAction('reject')}
                className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all
                  ${withdrawAction === 'reject' ? 'bg-red-600 text-white' : 'bg-navy-900 text-gray-400 border border-navy-700'}`}>
                ❌ Reject
              </button>
            </div>

            {withdrawAction === 'complete' && (
              <div className="space-y-4">
                <div>
                  <label className="label">TeleBirr Transaction Reference (optional)</label>
                  <input
                    type="text"
                    placeholder="Enter TeleBirr transfer reference after sending"
                    value={txReference}
                    onChange={e => setTxReference(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div className="bg-green-950/30 border border-green-800/50 rounded-xl p-3">
                  <p className="text-green-300 text-sm">
                    Confirm that you have sent <strong>{parseFloat(withdrawModal.amount).toFixed(2)} ETB</strong> via{' '}
                    {withdrawModal.payment_method} to <strong>{withdrawModal.payment_account}</strong>.
                    This will settle the player&apos;s locked funds and deduct from your cash on hand.
                  </p>
                </div>
              </div>
            )}

            {withdrawAction === 'approve' && (
              <div className="bg-blue-950/30 border border-blue-800/50 rounded-xl p-3">
                <p className="text-blue-300 text-sm">
                  Mark this withdrawal as approved while you send the TeleBirr payout. Click &quot;Pay &amp; Complete&quot; once sent.
                </p>
              </div>
            )}

            {withdrawAction === 'reject' && (
              <div>
                <label className="label">Rejection Reason <span className="text-red-400">*</span></label>
                <textarea
                  rows={3}
                  placeholder="e.g. Invalid TeleBirr account, name mismatch…"
                  value={withdrawRejectionReason}
                  onChange={e => setWithdrawRejectionReason(e.target.value)}
                  className="input-field resize-none"
                />
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => { setWithdrawModal(null); setTxReference(''); setWithdrawRejectionReason(''); }}
                className="btn-secondary flex-1">
                Cancel
              </button>
              <button
                onClick={handleWithdrawalProcess}
                disabled={processing}
                className={`flex-1 font-bold py-3 px-6 rounded-xl transition-all disabled:opacity-50
                  ${withdrawAction === 'complete' ? 'bg-green-600 hover:bg-green-500 text-white' :
                    withdrawAction === 'approve' ? 'bg-blue-600 hover:bg-blue-500 text-white' :
                    'bg-red-600 hover:bg-red-500 text-white'}`}>
                {processing ? 'Processing…' :
                  withdrawAction === 'complete' ? 'Confirm Payout' :
                  withdrawAction === 'approve' ? 'Confirm Approval' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

