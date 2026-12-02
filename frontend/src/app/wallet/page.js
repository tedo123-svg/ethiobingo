'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  FaArrowDown, FaArrowUp, FaCoins, FaHistory,
  FaCheckCircle, FaTimesCircle, FaClock, FaFileUpload, FaFilePdf, FaTrash, FaExternalLinkAlt
} from 'react-icons/fa';
import toast from 'react-hot-toast';
import { formatDistanceToNow } from 'date-fns';
import useAuthStore from '../../store/authStore';
import Navbar from '../../components/layout/Navbar';
import Modal from '../../components/ui/Modal';
import CopyButton from '../../components/ui/CopyButton';
import api from '../../lib/api';
import { getApiUrl } from '../../lib/config';
import { PageLoader } from '../../components/ui/LoadingSpinner';
import { useLanguage } from '../../lib/LanguageContext';

function StatusIcon({ status }) {
  if (status === 'approved' || status === 'completed')
    return <FaCheckCircle className="text-green-400" />;
  if (status === 'rejected')
    return <FaTimesCircle className="text-red-400" />;
  return <FaClock className="text-yellow-400" />;
}

function TxTypeLabel({ type, t }) {
  const colors = {
    deposit: 'text-green-400',
    prize_win: 'text-gold-400',
    platform_commission: 'text-emerald-400',
    refund: 'text-blue-400',
    bonus: 'text-purple-400',
    withdrawal: 'text-red-400',
    game_entry: 'text-orange-400',
  };
  const labelMap = {
    deposit: t('wallet.deposits'),
    withdrawal: t('wallet.withdrawals'),
    game_entry: t('wallet.gameEntries'),
    prize_win: t('wallet.prizeWins'),
    platform_commission: t('wallet.platformCommission'),
    refund: t('wallet.refunds'),
    adjustment: t('wallet.adjustments'),
  };
  return (
    <span className={`font-medium capitalize ${colors[type] || 'text-gray-300'}`}>
      {labelMap[type] || type?.replace(/_/g, ' ')}
    </span>
  );
}

export default function WalletPage() {
  const router = useRouter();
  const { user, isInitialized, initialize, balance, updateBalance } = useAuthStore();
  const { t } = useLanguage();
  const TX_TYPES = [
    { value: '', label: t('wallet.allTransactions') },
    { value: 'deposit', label: t('wallet.deposits') },
    { value: 'withdrawal', label: t('wallet.withdrawals') },
    { value: 'game_entry', label: t('wallet.gameEntries') },
    { value: 'prize_win', label: t('wallet.prizeWins') },
    { value: 'platform_commission', label: t('wallet.platformCommission') },
    { value: 'refund', label: t('wallet.refunds') },
  ];
  const [wallet, setWallet] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [deposits, setDeposits] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [txType, setTxType] = useState('');
  const [txPage, setTxPage] = useState(1);
  const [txPagination, setTxPagination] = useState({});

  // Deposit modal state
  const [showDeposit, setShowDeposit] = useState(false);
  const [depositStep, setDepositStep] = useState(1);
  const [depositForm, setDepositForm] = useState({ agent_id: '', amount: '', payment_method: 'TeleBirr' });
  const [receiptFile, setReceiptFile] = useState(null);
  const [receiptPreview, setReceiptPreview] = useState(null);
  const [submittingDeposit, setSubmittingDeposit] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [loadingAgent, setLoadingAgent] = useState(false);

  const API_URL = getApiUrl();

  // Withdraw modal state
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [withdrawForm, setWithdrawForm] = useState({ agent_id: '', amount: '', payment_method: 'TeleBirr', payment_account: '', account_name: '' });
  const [withdrawAgent, setWithdrawAgent] = useState(null);
  const [loadingWithdrawAgent, setLoadingWithdrawAgent] = useState(false);
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);

  useEffect(() => { initialize(); }, []);
  useEffect(() => {
    const syncHashModals = () => {
      if (typeof window === 'undefined') return;
      if (window.location.hash === '#deposit') {
        setShowDeposit(true);
        if (user) fetchRandomAgent();
      }
      if (window.location.hash === '#withdraw') {
        setShowWithdraw(true);
        if (user) fetchWithdrawAgent();
      }
    };
    syncHashModals();
    window.addEventListener('hashchange', syncHashModals);
    return () => window.removeEventListener('hashchange', syncHashModals);
  }, [user]);
  useEffect(() => {
    if (isInitialized && !user) router.push('/login');
    if (isInitialized && user) {
      loadAll();
    }
  }, [isInitialized, user?.id]);

  useEffect(() => {
    if (user?.id) loadTransactions();
  }, [txType, txPage]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [walletRes, depositsRes, withdrawalsRes, txRes] = await Promise.all([
        api.get('/wallet'),
        api.get('/deposits?limit=5'),
        api.get('/withdrawals?limit=5'),
        api.get(`/wallet/transactions?page=${txPage}&limit=15${txType ? `&type=${txType}` : ''}`),
      ]);
      if (walletRes.data.success) {
        setWallet(walletRes.data.data);
        updateBalance(walletRes.data.data.available_balance);
      }
      if (depositsRes.data.success) setDeposits(depositsRes.data.data.deposits || []);
      if (withdrawalsRes.data.success) setWithdrawals(withdrawalsRes.data.data.withdrawals || []);
      if (txRes.data.success) {
        setTransactions(txRes.data.data.transactions);
        setTxPagination(txRes.data.data.pagination);
      }
    } catch (err) {
      toast.error('Failed to load wallet data');
    } finally {
      setLoading(false);
    }
  };

  const fetchRandomAgent = async () => {
    setLoadingAgent(true);
    try {
      const res = await api.get('/deposits/random-agent');
      if (res.data.success) {
        const agent = res.data.data;
        setSelectedAgent(agent);
        setDepositForm(f => ({ ...f, agent_id: agent.id }));
      } else {
        setSelectedAgent(null);
        setDepositForm(f => ({ ...f, agent_id: '' }));
        toast.error(res.data.message || 'No active agents available');
      }
    } catch (err) {
      setSelectedAgent(null);
      setDepositForm(f => ({ ...f, agent_id: '' }));
      toast.error(err.response?.data?.message || 'Could not assign an agent. Try again.');
    } finally {
      setLoadingAgent(false);
    }
  };

  const fetchWithdrawAgent = async (amountValue = '') => {
    setLoadingWithdrawAgent(true);
    try {
      const queryStr = amountValue ? `?amount=${encodeURIComponent(amountValue)}` : '';
      const res = await api.get(`/withdrawals/random-agent${queryStr}`);
      if (res.data.success) {
        const agent = res.data.data;
        setWithdrawAgent(agent);
        setWithdrawForm(f => ({ ...f, agent_id: agent.id }));
      } else {
        setWithdrawAgent(null);
        setWithdrawForm(f => ({ ...f, agent_id: '' }));
        toast.error(res.data.message || 'No active agents available');
      }
    } catch (err) {
      setWithdrawAgent(null);
      setWithdrawForm(f => ({ ...f, agent_id: '' }));
      toast.error(err.response?.data?.message || 'Could not assign an agent. Try again.');
    } finally {
      setLoadingWithdrawAgent(false);
    }
  };

  const loadTransactions = async () => {
    try {
      const res = await api.get(`/wallet/transactions?page=${txPage}&limit=15${txType ? `&type=${txType}` : ''}`);
      if (res.data.success) {
        setTransactions(res.data.data.transactions);
        setTxPagination(res.data.data.pagination);
      }
    } catch {}
  };

  const handleReceiptChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase();
    const validTypes = ['image/jpeg', 'image/pjpeg', 'application/pdf'];
    if (!['jpg', 'jpeg', 'pdf'].includes(ext) || !validTypes.includes(file.type)) {
      toast.error('Only JPG/JPEG or PDF files are allowed');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Receipt file must be 5MB or smaller');
      e.target.value = '';
      return;
    }

    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    setReceiptFile(file);
    setReceiptPreview(file.type === 'application/pdf' ? null : URL.createObjectURL(file));
  };

  const clearReceipt = () => {
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    setReceiptFile(null);
    setReceiptPreview(null);
  };

  const handleDepositSubmit = async () => {
    if (!depositForm.agent_id || !depositForm.amount) {
      toast.error('Select an agent and enter amount'); return;
    }
    setSubmittingDeposit(true);
    try {
      const formData = new FormData();
      formData.append('agent_id', depositForm.agent_id);
      formData.append('amount', depositForm.amount);
      formData.append('payment_method', 'TeleBirr');
      if (receiptFile) {
        formData.append('receipt', receiptFile);
      }

      const res = await api.post('/deposits', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data.success) {
        toast.success('Deposit request submitted! Agent will review shortly.');
        setShowDeposit(false);
        setDepositStep(1);
        setDepositForm({ agent_id: '', amount: '', payment_method: 'TeleBirr' });
        setSelectedAgent(null);
        clearReceipt();
        loadAll();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit deposit');
    } finally {
      setSubmittingDeposit(false);
    }
  };

  const handleWithdrawSubmit = async () => {
    if (!withdrawForm.amount || !withdrawForm.payment_account) {
      toast.error('Fill in all required fields'); return;
    }
    setSubmittingWithdraw(true);
    try {
      const res = await api.post('/withdrawals', withdrawForm);
      if (res.data.success) {
        toast.success('Withdrawal request submitted! Your assigned agent will process it shortly.');
        setShowWithdraw(false);
        setWithdrawForm({ agent_id: '', amount: '', payment_method: 'TeleBirr', payment_account: '', account_name: '' });
        setWithdrawAgent(null);
        loadAll();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit withdrawal');
    } finally {
      setSubmittingWithdraw(false);
    }
  };

  if (!isInitialized || !user) return <PageLoader />;
  if (loading) return <><Navbar /><PageLoader /></>;

  const isCredit = (type) => ['deposit', 'prize_win', 'refund', 'bonus', 'demo_credit', 'platform_commission'].includes(type);

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-3xl font-black text-white mb-8">{t('wallet.title')}</h1>

        {/* Balance cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: t('wallet.availableBalance'), value: wallet?.available_balance, color: 'text-gold-400', big: true },
            { label: t('wallet.pendingDeposits'), value: wallet?.pending_deposit, color: 'text-yellow-400' },
            { label: t('wallet.totalDeposited'), value: wallet?.total_deposited, color: 'text-green-400' },
            { label: t('wallet.totalWinnings'), value: wallet?.total_winnings, color: 'text-purple-400' },
          ].map((s) => (
            <div key={s.label} className="card-gold">
              <p className="stat-label">{s.label}</p>
              <p className={`${s.big ? 'text-3xl' : 'text-xl'} font-black ${s.color}`}>
                {parseFloat(s.value || 0).toFixed(2)}
              </p>
              <p className="text-xs text-gray-600">{t('etb')}</p>
            </div>
          ))}
        </div>

        {/* Action buttons */}
        <div className="flex gap-4 mb-8">
          <button onClick={() => { setShowDeposit(true); fetchRandomAgent(); }} className="btn-primary flex items-center gap-2">
            <FaArrowDown /> {t('wallet.depositFunds')}
          </button>
          <button onClick={() => { setShowWithdraw(true); fetchWithdrawAgent(); }} className="btn-secondary flex items-center gap-2">
            <FaArrowUp /> {t('wallet.requestWithdrawal')}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Transactions */}
          <div className="lg:col-span-2">
            <div className="card">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <FaHistory size={16} className="text-gray-400" /> {t('wallet.transactions')}
                </h2>
                <select
                  value={txType}
                  onChange={(e) => { setTxType(e.target.value); setTxPage(1); }}
                  className="bg-navy-900 border border-navy-600 rounded-lg px-3 py-1.5 text-sm text-white"
                >
                  {TX_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>

              {transactions.length === 0 ? (
                <p className="text-gray-500 text-center py-10">{t('wallet.noTransactions')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-navy-700">
                        <th className="table-header text-left">{t('wallet.type')}</th>
                        <th className="table-header text-right">{t('wallet.amount')}</th>
                        <th className="table-header text-right">{t('wallet.balanceAfter')}</th>
                        <th className="table-header text-right hidden sm:table-cell">{t('wallet.date')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.map((tx) => (
                        <tr key={tx.id} className="table-row">
                          <td className="table-cell">
                            <TxTypeLabel type={tx.transaction_type} t={t} />
                            {tx.is_demo && <span className="text-xs text-gray-600 ml-1">(demo)</span>}
                          </td>
                          <td className={`table-cell text-right font-bold ${isCredit(tx.transaction_type) ? 'text-green-400' : 'text-red-400'}`}>
                            {isCredit(tx.transaction_type) ? '+' : '-'}{parseFloat(tx.amount).toFixed(2)} {t('etb')}
                          </td>
                          <td className="table-cell text-right text-gray-400">
                            {parseFloat(tx.balance_after).toFixed(2)}
                          </td>
                          <td className="table-cell text-right text-gray-500 hidden sm:table-cell text-xs">
                            {formatDistanceToNow(new Date(tx.created_at), { addSuffix: true })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Pagination */}
              {txPagination.pages > 1 && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t border-navy-700">
                  <button
                    disabled={txPage <= 1}
                    onClick={() => setTxPage(p => p - 1)}
                    className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40"
                  >{t('wallet.prev')}</button>
                  <span className="text-sm text-gray-400">
                    {t('wallet.pageOf').replace('{page}', txPage).replace('{pages}', txPagination.pages)}
                  </span>
                  <button
                    disabled={txPage >= txPagination.pages}
                    onClick={() => setTxPage(p => p + 1)}
                    className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40"
                  >{t('wallet.next')}</button>
                </div>
              )}
            </div>
          </div>

          {/* Right sidebar */}
          <div className="space-y-4">
            {/* Deposit history */}
            <div className="card">
              <h3 className="font-bold text-white mb-3">{t('wallet.recentDeposits')}</h3>
              {deposits.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-4">{t('wallet.noDeposits')}</p>
              ) : (
                deposits.map((d) => (
                  <div key={d.id} className="flex items-center justify-between py-2 border-b border-navy-700 last:border-0">
                    <div>
                      <p className="text-sm font-medium text-white">{parseFloat(d.amount).toFixed(2)} {t('etb')}</p>
                      <p className="text-xs text-gray-500">{d.agent_name || t('wallet.agent')}</p>
                      {d.receipt_url && (
                        <a
                          href={`${API_URL}${d.receipt_url}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-gold-400 hover:underline mt-0.5"
                        >
                          {t('wallet.viewReceipt')} <FaExternalLinkAlt size={9} />
                        </a>
                      )}
                    </div>
                    <span className={`status-badge status-${d.status}`}>{d.status}</span>
                  </div>
                ))
              )}
            </div>

            {/* Withdrawal history */}
            <div className="card">
              <h3 className="font-bold text-white mb-3">{t('wallet.recentWithdrawals')}</h3>
              {withdrawals.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-4">{t('wallet.noWithdrawals')}</p>
              ) : (
                withdrawals.map((w) => (
                  <div key={w.id} className="flex items-center justify-between py-2 border-b border-navy-700 last:border-0">
                    <div>
                      <p className="text-sm font-medium text-white">{parseFloat(w.amount).toFixed(2)} {t('etb')}</p>
                      <p className="text-xs text-gray-500">{w.payment_method} · {w.agent_name || t('wallet.agent')}</p>
                      {w.rejection_reason && w.status === 'rejected' && (
                        <p className="text-xs text-red-400 mt-0.5">{w.rejection_reason}</p>
                      )}
                    </div>
                    <span className={`status-badge status-${w.status}`}>{w.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </main>

      {/* ===== DEPOSIT MODAL ===== */}
      <Modal isOpen={showDeposit} onClose={() => { setShowDeposit(false); setDepositStep(1); clearReceipt(); setSelectedAgent(null); setDepositForm({ agent_id: '', amount: '', payment_method: 'TeleBirr' }); }} title={t('wallet.depositFunds')} maxWidth="max-w-lg">
        {depositStep === 1 && (
          <div className="space-y-5">
            <p className="text-sm text-gray-400">
              {t('wallet.depositStep1Desc')}
            </p>

            <div>
              <label className="label">{t('wallet.depositAmount')}</label>
              <input
                type="number" min="20" max="50000" placeholder={t('wallet.depositMin')}
                value={depositForm.amount}
                onChange={(e) => setDepositForm({ ...depositForm, amount: e.target.value })}
                className="input-field"
              />
            </div>

            {/* Assigned agent card */}
            <div>
              <label className="label">{t('wallet.assignedAgent')}</label>
              {loadingAgent ? (
                <div className="flex items-center gap-3 p-3 rounded-xl border border-navy-600 bg-navy-900">
                  <div className="w-8 h-8 bg-navy-700 rounded-full animate-pulse" />
                  <p className="text-gray-500 text-sm">{t('wallet.assigningAgent')}</p>
                </div>
              ) : selectedAgent ? (
                <div className="flex items-center gap-3 p-3 rounded-xl border border-gold-500 bg-gold-500/10">
                  <div className="w-8 h-8 bg-gold-gradient rounded-full flex items-center justify-center text-navy-950 font-bold text-xs flex-shrink-0">
                    {selectedAgent.agent_code}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-white text-sm">{selectedAgent.display_name}</p>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="text-xs text-gray-400">{selectedAgent.payment_method || 'TeleBirr'}</span>
                      <CopyButton value={selectedAgent.payment_account || selectedAgent.phone_number} />
                    </div>
                  </div>
                  {selectedAgent.is_online && <span className="w-2 h-2 bg-green-400 rounded-full" title="Online" />}
                  <button type="button" onClick={fetchRandomAgent} className="text-xs text-gold-400 hover:underline ml-1">
                    {t('wallet.changeBtn')}
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between p-3 rounded-xl border border-red-800/50 bg-red-950/30">
                  <p className="text-red-400 text-sm">{t('wallet.noAgents')}</p>
                  <button onClick={fetchRandomAgent} className="text-xs text-gold-400 hover:underline">{t('retry')}</button>
                </div>
              )}
            </div>

            <div>
              <label className="label">{t('wallet.paymentMethod')}</label>
              <select value="TeleBirr" disabled className="input-field opacity-90 cursor-not-allowed">
                <option value="TeleBirr">TeleBirr</option>
              </select>
            </div>

            <button
              disabled={!depositForm.agent_id || !depositForm.amount || loadingAgent}
              onClick={() => setDepositStep(2)}
              className="btn-primary w-full disabled:opacity-50"
            >
              {t('wallet.continueBtn')}
            </button>
          </div>
        )}

        {depositStep === 2 && selectedAgent && (
          <div className="space-y-5">
            <div className="bg-navy-900 border border-gold-500/30 rounded-xl p-4">
              <h3 className="font-bold text-gold-400 mb-3">{t('wallet.paymentInstructions')}</h3>
              <p className="text-sm text-gray-300 whitespace-pre-line">{selectedAgent.payment_instructions}</p>
              <div className="mt-3 pt-3 border-t border-navy-700 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-gray-400">
                    {selectedAgent.payment_method || 'TeleBirr'} ({selectedAgent.display_name}):
                  </span>
                  <CopyButton value={selectedAgent.payment_account || selectedAgent.phone_number} />
                </div>
                <p className="text-xs text-gray-400">
                  {t('wallet.amountToSend')} <span className="text-gold-400 font-bold">{depositForm.amount} {t('etb')}</span>
                </p>
                <p className="text-xs text-gray-400">
                  {t('wallet.includePlayerId')} <span className="text-white font-bold">{user.player_id}</span>
                </p>
              </div>
            </div>

            <div>
              <label className="label">{t('wallet.uploadReceipt')}</label>
              {!receiptFile ? (
                <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-navy-600 hover:border-gold-500/60 rounded-xl p-4 cursor-pointer bg-navy-900/60 transition-colors">
                  <FaFileUpload className="text-gold-400" size={22} />
                  <span className="text-xs text-gray-300 font-medium">{t('wallet.clickChooseReceipt')}</span>
                  <span className="text-[11px] text-gray-500">{t('wallet.receiptHint')}</span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.pdf,image/jpeg,application/pdf"
                    onChange={handleReceiptChange}
                    className="hidden"
                  />
                </label>
              ) : (
                <div className="bg-navy-900 border border-gold-500/40 rounded-xl p-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {receiptPreview ? (
                      <img src={receiptPreview} alt="Receipt preview" className="w-12 h-12 rounded-lg object-cover border border-navy-700 flex-shrink-0" />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-red-900/40 border border-red-700/50 flex items-center justify-center flex-shrink-0">
                        <FaFilePdf className="text-red-400" size={20} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm text-white font-medium truncate">{receiptFile.name}</p>
                      <p className="text-xs text-gray-500">{(receiptFile.size / 1024).toFixed(1)} KB</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearReceipt}
                    className="p-2 rounded-lg text-gray-400 hover:text-red-400 hover:bg-red-900/20 transition-colors flex-shrink-0"
                    title="Remove file"
                  >
                    <FaTrash size={14} />
                  </button>
                </div>
              )}
            </div>

            <div className="flex gap-3">
              <button onClick={() => setDepositStep(1)} className="btn-secondary flex-1">← {t('back')}</button>
              <button onClick={handleDepositSubmit} disabled={submittingDeposit} className="btn-primary flex-1">
                {submittingDeposit ? t('wallet.submitting') : t('wallet.submitDeposit')}
              </button>
            </div>

            <p className="text-xs text-gray-500 text-center">
              {t('wallet.agentWarning')}
            </p>
          </div>
        )}
      </Modal>

      {/* ===== WITHDRAW MODAL ===== */}
      <Modal
        isOpen={showWithdraw}
        onClose={() => {
          setShowWithdraw(false);
          setWithdrawAgent(null);
          setWithdrawForm({ agent_id: '', amount: '', payment_method: 'TeleBirr', payment_account: '', account_name: '' });
        }}
        title={t('wallet.requestWithdrawal')}
      >
        <div className="space-y-5">
          <div className="bg-navy-900 rounded-xl p-3">
            <p className="text-xs text-gray-400">{t('wallet.availableBalance')}</p>
            <p className="text-2xl font-black text-gold-400">{parseFloat(balance || 0).toFixed(2)} {t('etb')}</p>
          </div>

          {/* Assigned agent card */}
          <div>
            <label className="label">{t('wallet.assignedPayoutAgent')}</label>
            {loadingWithdrawAgent ? (
              <div className="flex items-center gap-3 p-3 rounded-xl border border-navy-600 bg-navy-900">
                <div className="w-8 h-8 bg-navy-700 rounded-full animate-pulse" />
                <p className="text-gray-500 text-sm">{t('wallet.assigningAgent')}</p>
              </div>
            ) : withdrawAgent ? (
              <div className="flex items-center gap-3 p-3 rounded-xl border border-gold-500 bg-gold-500/10">
                <div className="w-8 h-8 bg-gold-gradient rounded-full flex items-center justify-center text-navy-950 font-bold text-xs flex-shrink-0">
                  {withdrawAgent.agent_code}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-white text-sm">{withdrawAgent.display_name}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <span className="text-xs text-gray-400">{withdrawAgent.payment_method || 'TeleBirr'}</span>
                    <CopyButton value={withdrawAgent.payment_account || withdrawAgent.phone_number} />
                  </div>
                </div>
                {withdrawAgent.is_online && <span className="w-2 h-2 bg-green-400 rounded-full" title="Online" />}
                <button type="button" onClick={() => fetchWithdrawAgent(withdrawForm.amount)} className="text-xs text-gold-400 hover:underline ml-1">
                  {t('wallet.changeBtn')}
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between p-3 rounded-xl border border-red-800/50 bg-red-950/30">
                <p className="text-red-400 text-sm">{t('wallet.noAgents')}</p>
                <button type="button" onClick={() => fetchWithdrawAgent(withdrawForm.amount)} className="text-xs text-gold-400 hover:underline">{t('retry')}</button>
              </div>
            )}
          </div>

          <div>
            <label className="label">{t('wallet.withdrawAmount')}</label>
            <input
              type="number" min="50" max="10000" placeholder={t('wallet.withdrawMin')}
              value={withdrawForm.amount}
              onChange={(e) => setWithdrawForm({ ...withdrawForm, amount: e.target.value })}
              onBlur={() => { if (parseFloat(withdrawForm.amount) > 0) fetchWithdrawAgent(withdrawForm.amount); }}
              className="input-field"
            />
          </div>

          <div>
            <label className="label">{t('wallet.paymentMethod')}</label>
            <select
              value={withdrawForm.payment_method}
              onChange={(e) => setWithdrawForm({ ...withdrawForm, payment_method: e.target.value })}
              className="input-field"
            >
              <option value="TeleBirr">TeleBirr</option>
            </select>
          </div>

          <div>
            <label className="label">{t('wallet.teleBirrPhone')}</label>
            <input
              type="text" placeholder={t('wallet.teleBirrPhonePlaceholder')}
              value={withdrawForm.payment_account}
              onChange={(e) => setWithdrawForm({ ...withdrawForm, payment_account: e.target.value })}
              className="input-field"
            />
          </div>

          <div>
            <label className="label">{t('wallet.accountName')}</label>
            <input
              type="text" placeholder={t('wallet.accountNamePlaceholder')}
              value={withdrawForm.account_name}
              onChange={(e) => setWithdrawForm({ ...withdrawForm, account_name: e.target.value })}
              className="input-field"
            />
          </div>

          <p className="text-xs text-gray-500">
            {t('wallet.withdrawNote')}
          </p>

          <button
            onClick={handleWithdrawSubmit}
            disabled={submittingWithdraw || loadingWithdrawAgent || !withdrawForm.agent_id}
            className="btn-primary w-full disabled:opacity-50"
          >
            {submittingWithdraw ? t('wallet.submitting') : t('wallet.requestWithdrawalBtn')}
          </button>
        </div>
      </Modal>
    </div>
  );
}

