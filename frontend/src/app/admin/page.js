'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  FaUsers, FaGamepad, FaTrophy, FaCoins, FaArrowDown, FaArrowUp,
  FaShieldAlt, FaBan, FaCheck, FaTimes, FaChartBar, FaCog, FaPlus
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

// ── small reusable stat card ──────────────────────────────────────────────
function StatCard({ label, value, icon, color = 'text-gold-400', sub }) {
  return (
    <div className="card-gold">
      <div className={`text-2xl mb-2 ${color}`}>{icon}</div>
      <p className="text-2xl font-black text-white">{value ?? '—'}</p>
      <p className="text-sm text-gray-400">{label}</p>
      {sub && <p className="text-xs text-gray-600 mt-0.5">{sub}</p>}
    </div>
  );
}

// ── status badge ──────────────────────────────────────────────────────────
function StatusBadge({ status }) {
  const map = {
    pending: 'status-pending', approved: 'status-approved',
    rejected: 'status-rejected', completed: 'status-completed',
    active: 'status-active', suspended: 'bg-orange-900/50 text-orange-400',
    banned: 'bg-red-900/50 text-red-400',
  };
  return <span className={`status-badge ${map[status] || 'bg-gray-700 text-gray-300'}`}>{status}</span>;
}

// ── tabs ──────────────────────────────────────────────────────────────────
const TABS = ['Overview', 'Players', 'Deposits', 'Withdrawals', 'Games', 'Agents', 'Settings'];

export default function AdminPage() {
  const router = useRouter();
  const { user, isInitialized, initialize } = useAuthStore();
  const [tab, setTab] = useState('Overview');
  const [loading, setLoading] = useState(true);

  // Data state
  const [dashboard, setDashboard] = useState(null);
  const [players, setPlayers] = useState([]);
  const [playerSearch, setPlayerSearch] = useState('');
  const [playerPage, setPlayerPage] = useState(1);
  const [playerPagination, setPlayerPagination] = useState({});
  const [deposits, setDeposits] = useState([]);
  const [dPage, setDPage] = useState(1);
  const [dPagination, setDPagination] = useState({});
  const [dFilter, setDFilter] = useState('');
  const [withdrawals, setWithdrawals] = useState([]);
  const [wPage, setWPage] = useState(1);
  const [wPagination, setWPagination] = useState({});
  const [wFilter, setWFilter] = useState('pending');
  const [games, setGames] = useState([]);
  const [gPage, setGPage] = useState(1);
  const [gPagination, setGPagination] = useState({});
  const [agents, setAgents] = useState([]);
  const [agentSummary, setAgentSummary] = useState(null);
  const [settings, setSettings] = useState([]);

  // Modal state
  const [confirmModal, setConfirmModal] = useState(null);
  const [settingEdit, setSettingEdit] = useState(null);
  const [showAddAgent, setShowAddAgent] = useState(false);
  const [balanceModal, setBalanceModal] = useState(null); // { player_id, full_name, balance }
  const [balanceForm, setBalanceForm] = useState({ amount: '', note: '' });
  const [agentForm, setAgentForm] = useState({
    full_name: '',
    display_name: '',
    phone_number: '',
    password: '',
    email: '',
    payment_account: '',
    payment_instructions: '',
    daily_limit: '50000',
  });
  const [processing, setProcessing] = useState(false);
  const API_URL = getApiUrl();

  useEffect(() => { initialize(); }, []);
  useEffect(() => {
    if (!isInitialized) return;
    if (!user) { router.push('/login'); return; }
    if (!['admin', 'superadmin'].includes(user.role)) { router.push('/dashboard'); return; }
    loadDashboard();
  }, [isInitialized, user]);

  useEffect(() => { if (tab === 'Players') loadPlayers(); }, [tab, playerPage, playerSearch]);
  useEffect(() => { if (tab === 'Deposits') loadDeposits(); }, [tab, dPage, dFilter]);
  useEffect(() => { if (tab === 'Withdrawals') loadWithdrawals(); }, [tab, wPage, wFilter]);
  useEffect(() => { if (tab === 'Games') loadGames(); }, [tab, gPage]);
  useEffect(() => { if (tab === 'Agents') loadAgents(); }, [tab]);
  useEffect(() => { if (tab === 'Settings') loadSettings(); }, [tab]);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/dashboard');
      if (res.data.success) setDashboard(res.data.data);
    } catch { toast.error('Failed to load dashboard'); }
    finally { setLoading(false); }
  };

  const loadPlayers = async () => {
    try {
      const res = await api.get(`/admin/players?page=${playerPage}&limit=20&search=${playerSearch}`);
      if (res.data.success) {
        setPlayers(res.data.data.players);
        setPlayerPagination(res.data.data.pagination);
      }
    } catch {}
  };

  const loadDeposits = async () => {
    try {
      const res = await api.get(`/admin/deposits?page=${dPage}&limit=20${dFilter ? `&status=${dFilter}` : ''}`);
      if (res.data.success) {
        setDeposits(res.data.data.deposits);
        setDPagination(res.data.data.pagination);
      }
    } catch {}
  };

  const loadWithdrawals = async () => {
    try {
      const res = await api.get(`/withdrawals/admin/all?page=${wPage}&limit=20&status=${wFilter}`);
      if (res.data.success) {
        setWithdrawals(res.data.data.withdrawals);
        setWPagination(res.data.data.pagination);
      }
    } catch {}
  };

  const loadGames = async () => {
    try {
      const res = await api.get(`/admin/games?page=${gPage}&limit=20`);
      if (res.data.success) {
        setGames(res.data.data.games);
        setGPagination(res.data.data.pagination);
      }
    } catch {}
  };

  const loadAgents = async () => {
    try {
      const res = await api.get('/admin/agents');
      if (res.data.success) {
        setAgents(res.data.data);
        if (res.data.summary) setAgentSummary(res.data.summary);
      }
    } catch {}
  };

  const loadSettings = async () => {
    try {
      const res = await api.get('/admin/settings');
      if (res.data.success) setSettings(res.data.data);
    } catch {}
  };

  const handlePlayerStatus = async (playerId, status) => {
    setProcessing(true);
    try {
      await api.patch(`/admin/players/${playerId}/status`, { status });
      toast.success(`Player ${status}`);
      setConfirmModal(null);
      loadPlayers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setProcessing(false); }
  };

  const handleResetAllBalances = async () => {
    setProcessing(true);
    try {
      const res = await api.post('/admin/players/reset-balances', {
        reason: 'Demo balance reset to 0 for system launch',
      });
      toast.success(res.data?.message || 'All user balances reset to 0.00 ETB');
      setConfirmModal(null);
      loadPlayers();
      loadDashboard();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reset balances');
    } finally { setProcessing(false); }
  };

  const handleWithdrawal = async (id, action) => {
    setProcessing(true);
    try {
      await api.patch(`/withdrawals/${id}/process`, { action });
      toast.success(`Withdrawal ${action}d`);
      setConfirmModal(null);
      loadWithdrawals();
      loadDashboard();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setProcessing(false); }
  };

  const handleSaveSetting = async () => {
    if (!settingEdit) return;
    setProcessing(true);
    try {
      await api.patch(`/admin/settings/${settingEdit.key}`, { value: settingEdit.value });
      toast.success('Setting updated');
      setSettingEdit(null);
      loadSettings();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setProcessing(false); }
  };

  const handleCreateAgent = async (e) => {
    e.preventDefault();
    if (!agentForm.full_name.trim() || !agentForm.phone_number.trim() || !agentForm.password) {
      toast.error('Full name, phone number, and password are required');
      return;
    }
    setProcessing(true);
    try {
      const res = await api.post('/admin/agents', agentForm);
      if (res.data.success) {
        toast.success(`Agent ${res.data.data.agent_code} created!`);
        setShowAddAgent(false);
        setAgentForm({
          full_name: '',
          display_name: '',
          phone_number: '',
          password: '',
          email: '',
          payment_account: '',
          payment_instructions: '',
          daily_limit: '50000',
        });
        loadAgents();
        loadDashboard();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create agent');
    } finally { setProcessing(false); }
  };

  const handleBalanceAdjust = async (e) => {
    e.preventDefault();
    if (!balanceModal || !balanceForm.amount) return;
    setProcessing(true);
    try {
      const res = await api.post(`/admin/players/${balanceModal.player_id}/adjust-balance`, {
        amount: parseFloat(balanceForm.amount),
        note: balanceForm.note,
      });
      if (res.data.success) {
        toast.success(`Balance updated for ${balanceModal.full_name}: ${res.data.data.new_balance.toFixed(2)} ETB`);
        setBalanceModal(null);
        setBalanceForm({ amount: '', note: '' });
        loadPlayers();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to adjust balance');
    } finally { setProcessing(false); }
  };

  const handleToggleAgentStatus = async (agent) => {    setProcessing(true);
    try {
      await api.patch(`/admin/agents/${agent.id}/status`, { is_active: !agent.is_active });
      toast.success(agent.is_active ? 'Agent suspended' : 'Agent activated');
      loadAgents();
      loadDashboard();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setProcessing(false); }
  };

  const handleToggleDemoBots = async () => {
    const nextEnabled = !(dashboard?.demo_bots_enabled ?? true);
    setProcessing(true);
    try {
      const res = await api.post('/admin/demo-bots/toggle', { enabled: nextEnabled });
      if (res.data.success) {
        toast.success(`Demo players ${nextEnabled ? 'enabled' : 'disabled'}`);
        setDashboard(prev => prev ? { ...prev, demo_bots_enabled: nextEnabled } : prev);
        if (tab === 'Settings') loadSettings();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update demo players');
    } finally { setProcessing(false); }
  };

  if (!isInitialized || !user) return <PageLoader />;
  if (loading && tab === 'Overview') return <><Navbar /><PageLoader /></>;

  const s = dashboard?.stats;

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Page header */}
        <div className="flex items-center gap-3 mb-8">
          <div className="w-10 h-10 bg-red-900/50 border border-red-700/50 rounded-xl flex items-center justify-center">
            <FaShieldAlt className="text-red-400" />
          </div>
          <div>
            <h1 className="text-3xl font-black text-white">Admin Dashboard</h1>
            <p className="text-gray-500 text-sm">Platform management &amp; oversight</p>
          </div>
        </div>

        {/* Tab nav */}
        <div className="flex gap-1 flex-wrap mb-8 bg-navy-900 p-1 rounded-2xl">
          {TABS.map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition-all
                ${tab === t ? 'bg-gold-gradient text-navy-950 font-bold' : 'text-gray-400 hover:text-white'}`}>
              {t}
            </button>
          ))}
        </div>

        {/* ── OVERVIEW ── */}
        {tab === 'Overview' && s && (
          <div>
            {/* Demo Bots Control Banner */}
            <div className="card mb-6 border border-[#2d4a40] bg-navy-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-bold text-white flex items-center gap-2">
                  <FaUsers className="text-[#52c97e]" /> Demo Players Mode
                  <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                    (dashboard?.demo_bots_enabled ?? true)
                      ? 'bg-emerald-900/60 text-emerald-300 border border-emerald-500/40'
                      : 'bg-gray-800 text-gray-400 border border-gray-600'
                  }`}>
                    {(dashboard?.demo_bots_enabled ?? true) ? 'ACTIVE' : 'OFF'}
                  </span>
                </h2>
                <p className="text-xs text-gray-400 mt-1">
                  Simulates 5 active players in each Bingo room and 200 tickets per FastKeno draw so the platform feels lively for new players.
                </p>
              </div>
              <button
                type="button"
                disabled={processing}
                onClick={handleToggleDemoBots}
                className={`px-4 py-2 rounded-xl font-bold text-xs whitespace-nowrap transition-colors ${
                  (dashboard?.demo_bots_enabled ?? true)
                    ? 'bg-red-900/50 hover:bg-red-800/70 text-red-200 border border-red-600/50'
                    : 'bg-[#49b675] hover:bg-[#3ca366] text-white'
                }`}
              >
                {(dashboard?.demo_bots_enabled ?? true) ? 'Turn Demo Players OFF' : 'Turn Demo Players ON'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
              <StatCard label="Total Players"      value={s.total_players}           icon={<FaUsers />}    color="text-blue-400" />
              <StatCard label="Active (24h)"       value={s.active_players_24h}      icon={<FaUsers />}    color="text-green-400" />
              <StatCard label="Currently Playing"  value={s.players_currently_playing} icon={<FaGamepad />} color="text-purple-400" />
              <StatCard label="Active Rooms"       value={s.active_rooms}            icon={<FaGamepad />}  color="text-cyan-400" />
              <StatCard label="Total Deposits"     value={`${parseFloat(s.total_deposits_etb||0).toFixed(0)} ETB`}    icon={<FaArrowDown />} color="text-green-400" />
              <StatCard label="Total Withdrawals"  value={`${parseFloat(s.total_withdrawals_etb||0).toFixed(0)} ETB`} icon={<FaArrowUp />}   color="text-red-400" />
              <StatCard label="Prizes Paid"        value={`${parseFloat(s.total_prizes_paid_etb||0).toFixed(0)} ETB`} icon={<FaTrophy />}    color="text-gold-400" />
              <StatCard label="Platform Revenue"   value={`${parseFloat(s.total_platform_revenue||0).toFixed(0)} ETB`} icon={<FaCoins />}   color="text-gold-400" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-8">
              <div className="card-gold border-yellow-600/50 text-center">
                <p className="text-3xl font-black text-yellow-400">{s.pending_deposits}</p>
                <p className="text-sm text-gray-400">Pending Deposits</p>
                <button onClick={() => setTab('Deposits')} className="text-xs text-gold-400 mt-2 hover:underline">Review →</button>
              </div>
              <div className="card-gold border-orange-600/50 text-center">
                <p className="text-3xl font-black text-orange-400">{s.pending_withdrawals}</p>
                <p className="text-sm text-gray-400">Pending Withdrawals</p>
                <button onClick={() => setTab('Withdrawals')} className="text-xs text-gold-400 mt-2 hover:underline">Review →</button>
              </div>
              <div className="card-gold border-purple-600/50 text-center">
                <p className="text-3xl font-black text-purple-400">{s.completed_games}</p>
                <p className="text-sm text-gray-400">Completed Games</p>
                <button onClick={() => setTab('Games')} className="text-xs text-gold-400 mt-2 hover:underline">View →</button>
              </div>
            </div>

            {/* Recent activity */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="card">
                <h3 className="font-bold text-white mb-4">Recent Deposits</h3>
                <table className="w-full">
                  <tbody>
                    {(dashboard?.recentDeposits || []).map(d => (
                      <tr key={d.id} className="table-row">
                        <td className="table-cell">
                          <p className="text-sm font-medium text-white">{d.full_name}</p>
                          <p className="text-xs text-gray-500">{d.player_id}</p>
                        </td>
                        <td className="table-cell text-right font-bold text-green-400">{parseFloat(d.amount).toFixed(2)} ETB</td>
                        <td className="table-cell text-right"><StatusBadge status={d.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card">
                <h3 className="font-bold text-white mb-4">Recent Winners</h3>
                <table className="w-full">
                  <tbody>
                    {(dashboard?.recentWinners || []).map(w => (
                      <tr key={w.id} className="table-row">
                        <td className="table-cell">
                          <p className="text-sm font-medium text-white">{w.full_name}</p>
                          <p className="text-xs text-gray-500">{w.room_name} · {w.winning_pattern}</p>
                        </td>
                        <td className="table-cell text-right font-bold text-gold-400">{parseFloat(w.prize_amount).toFixed(2)} ETB</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Agent financials overview */}
            <div className="card mt-6">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="font-bold text-white">Agent Earnings &amp; Cash Flow</h3>
                  <p className="text-xs text-gray-400">
                    Deposits collected, withdrawals paid out, and net cash/revenue held by each agent (Platform Revenue: <span className="text-gold-400 font-bold">{parseFloat(s.total_platform_revenue || 0).toFixed(2)} ETB</span>)
                  </p>
                </div>
                <button onClick={() => setTab('Agents')} className="text-xs text-gold-400 hover:underline whitespace-nowrap">
                  Manage Agents →
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-navy-700">
                      <th className="table-header text-left">Agent</th>
                      <th className="table-header text-right">Deposited</th>
                      <th className="table-header text-right">Withdrawn</th>
                      <th className="table-header text-right">Net / On Hand</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(dashboard?.agentFinancials || []).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="table-cell text-center text-gray-500 py-6">No agents registered</td>
                      </tr>
                    ) : (
                      (dashboard?.agentFinancials || []).map(a => {
                        const netVal = parseFloat(a.net_revenue || 0);
                        return (
                          <tr key={a.id} className="table-row">
                            <td className="table-cell">
                              <p className="text-sm font-medium text-white">{a.display_name}</p>
                              <p className="text-xs text-gray-500">{a.agent_code} · {a.phone_number}</p>
                            </td>
                            <td className="table-cell text-right font-bold text-green-400">
                              {parseFloat(a.total_deposited || 0).toFixed(2)} ETB
                            </td>
                            <td className="table-cell text-right font-bold text-red-400">
                              {parseFloat(a.total_withdrawn || 0).toFixed(2)} ETB
                            </td>
                            <td className={`table-cell text-right font-black ${netVal >= 0 ? 'text-gold-400' : 'text-orange-400'}`}>
                              {netVal.toFixed(2)} ETB
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── PLAYERS ── */}
        {tab === 'Players' && (
          <div className="card">
            <div className="flex flex-wrap items-center gap-3 mb-5">
              <input
                type="text" placeholder="Search by name, phone, or player ID…"
                value={playerSearch}
                onChange={e => { setPlayerSearch(e.target.value); setPlayerPage(1); }}
                className="input-field flex-1 min-w-48 py-2"
              />
              <button
                type="button"
                onClick={() => setConfirmModal({
                  type: 'resetBalances',
                  label: 'Reset ALL user balances to 0.00 ETB? This clears any previous demo balances across all accounts.',
                })}
                className="bg-red-900/40 hover:bg-red-900/70 border border-red-700/50 text-red-300 text-sm font-semibold px-4 py-2 rounded-xl transition-colors whitespace-nowrap"
              >
                Reset All Balances to 0
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-navy-700">
                    <th className="table-header text-left">Player</th>
                    <th className="table-header text-left hidden sm:table-cell">Phone</th>
                    <th className="table-header text-right hidden md:table-cell">Balance</th>
                    <th className="table-header text-center">Status</th>
                    <th className="table-header text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {players.map(p => (
                    <tr key={p.id} className="table-row">
                      <td className="table-cell">
                        <p className="font-medium text-white text-sm">{p.full_name}</p>
                        <p className="text-xs text-gray-500">{p.player_id}</p>
                      </td>
                      <td className="table-cell hidden sm:table-cell text-sm">{p.phone_number}</td>
                      <td className="table-cell text-right hidden md:table-cell text-sm text-gold-400">
                        {parseFloat(p.available_balance || 0).toFixed(2)} ETB
                      </td>
                      <td className="table-cell text-center"><StatusBadge status={p.account_status} /></td>
                      <td className="table-cell text-center">
                        <div className="flex gap-2 justify-center flex-wrap">
                          <button
                            onClick={() => { setBalanceModal({ player_id: p.player_id, full_name: p.full_name, balance: p.available_balance }); setBalanceForm({ amount: '', note: '' }); }}
                            className="text-xs bg-gold-900/40 text-gold-400 px-2 py-1 rounded-lg hover:bg-gold-900/70">
                            💰 Balance
                          </button>
                          {p.account_status !== 'suspended' && (
                            <button
                              onClick={() => setConfirmModal({ type: 'player', id: p.id, action: 'suspended', label: `Suspend ${p.full_name}?` })}
                              className="text-xs bg-orange-900/40 text-orange-400 px-2 py-1 rounded-lg hover:bg-orange-900/70">
                              Suspend
                            </button>
                          )}
                          {p.account_status === 'suspended' && (
                            <button
                              onClick={() => setConfirmModal({ type: 'player', id: p.id, action: 'active', label: `Reactivate ${p.full_name}?` })}
                              className="text-xs bg-green-900/40 text-green-400 px-2 py-1 rounded-lg hover:bg-green-900/70">
                              Activate
                            </button>
                          )}
                          {p.account_status !== 'banned' && (
                            <button
                              onClick={() => setConfirmModal({ type: 'player', id: p.id, action: 'banned', label: `Ban ${p.full_name}?` })}
                              className="text-xs bg-red-900/40 text-red-400 px-2 py-1 rounded-lg hover:bg-red-900/70">
                              Ban
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {playerPagination.pages > 1 && (
              <div className="flex justify-between items-center mt-4 pt-4 border-t border-navy-700">
                <button disabled={playerPage <= 1} onClick={() => setPlayerPage(p => p - 1)}
                  className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40">← Prev</button>
                <span className="text-sm text-gray-400">Page {playerPage} / {playerPagination.pages}</span>
                <button disabled={playerPage >= playerPagination.pages} onClick={() => setPlayerPage(p => p + 1)}
                  className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40">Next →</button>
              </div>
            )}
          </div>
        )}

        {/* ── DEPOSITS (view only — agents handle approval) ── */}
        {tab === 'Deposits' && (
          <div className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <p className="text-sm text-gray-400">
                Deposits are approved by assigned payment agents. This view shows platform-wide deposit activity.
              </p>
              <div className="flex gap-2 flex-wrap">
                {['', 'pending', 'approved', 'rejected'].map(f => (
                  <button key={f} onClick={() => { setDFilter(f); setDPage(1); }}
                    className={`px-3 py-1.5 rounded-lg text-sm transition-all
                      ${dFilter === f ? 'bg-gold-gradient text-navy-950 font-bold' : 'bg-navy-900 text-gray-400 hover:text-white'}`}>
                    {f || 'All'}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-navy-700">
                    <th className="table-header text-left">Player</th>
                    <th className="table-header text-right">Amount</th>
                    <th className="table-header text-left hidden sm:table-cell">Method &amp; Agent</th>
                    <th className="table-header text-center">Status</th>
                    <th className="table-header text-right hidden md:table-cell">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {deposits.map(d => (
                    <tr key={d.id} className="table-row">
                      <td className="table-cell">
                        <p className="font-medium text-white text-sm">{d.full_name}</p>
                        <p className="text-xs text-gray-500">{d.player_id}</p>
                      </td>
                      <td className="table-cell text-right font-bold text-green-400">{parseFloat(d.amount).toFixed(2)} ETB</td>
                      <td className="table-cell hidden sm:table-cell text-sm text-gray-400">
                        <div>{d.payment_method || '—'}</div>
                        {d.agent_name && <div className="text-xs text-gray-500">Agent: {d.agent_name}</div>}
                        {d.receipt_url && (
                          <a
                            href={`${API_URL}${d.receipt_url}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-gold-400 hover:underline inline-block mt-0.5"
                          >
                            View Receipt ↗
                          </a>
                        )}
                      </td>
                      <td className="table-cell text-center"><StatusBadge status={d.status} /></td>
                      <td className="table-cell text-right text-xs text-gray-500 hidden md:table-cell">
                        {formatDistanceToNow(new Date(d.created_at), { addSuffix: true })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {dPagination.pages > 1 && (
              <div className="flex justify-between items-center mt-4 pt-4 border-t border-navy-700">
                <button disabled={dPage <= 1} onClick={() => setDPage(p => p - 1)}
                  className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40">← Prev</button>
                <span className="text-sm text-gray-400">Page {dPage} / {dPagination.pages}</span>
                <button disabled={dPage >= dPagination.pages} onClick={() => setDPage(p => p + 1)}
                  className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40">Next →</button>
              </div>
            )}
          </div>
        )}

        {/* ── WITHDRAWALS ── */}
        {tab === 'Withdrawals' && (
          <div className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <p className="text-sm text-gray-400">
                Withdrawals are routed to assigned payment agents. Admins can monitor all payouts or intervene if needed.
              </p>
              <div className="flex gap-2 flex-wrap">
                {['pending', 'approved', 'completed', 'rejected', ''].map(f => (
                  <button key={f} onClick={() => { setWFilter(f); setWPage(1); }}
                    className={`px-3 py-1.5 rounded-lg text-sm transition-all
                      ${wFilter === f ? 'bg-gold-gradient text-navy-950 font-bold' : 'bg-navy-900 text-gray-400 hover:text-white'}`}>
                    {f || 'All'}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-navy-700">
                    <th className="table-header text-left">Player</th>
                    <th className="table-header text-right">Amount</th>
                    <th className="table-header text-left hidden sm:table-cell">Account &amp; Agent</th>
                    <th className="table-header text-center">Status</th>
                    <th className="table-header text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {withdrawals.map(w => (
                    <tr key={w.id} className="table-row">
                      <td className="table-cell">
                        <p className="font-medium text-white text-sm">{w.full_name}</p>
                        <p className="text-xs text-gray-500">{w.player_id}</p>
                        {/* Show TeleBirr account on mobile inline */}
                        <div className="mt-1 sm:hidden">
                          <p className="text-xs text-gray-500">Send to:</p>
                          <p className="text-white font-bold text-sm tracking-wide">{w.payment_account}</p>
                          {w.account_name && <p className="text-xs text-gray-400">{w.account_name}</p>}
                          {w.agent_name && <p className="text-xs text-gold-400 mt-0.5">Agent: {w.agent_name}</p>}
                        </div>
                      </td>
                      <td className="table-cell text-right font-bold text-red-400">{parseFloat(w.amount).toFixed(2)} ETB</td>
                      <td className="table-cell hidden sm:table-cell text-sm">
                        <p className="text-xs text-gray-500 mb-0.5">Send to:</p>
                        <p className="text-white font-bold tracking-wide">{w.payment_account}</p>
                        {w.account_name && <p className="text-xs text-gray-400">{w.account_name}</p>}
                        <p className="text-xs text-gray-500">
                          {w.payment_method} · <span className="text-gold-400">Agent: {w.agent_name || 'Unassigned'}</span>
                        </p>
                      </td>
                      <td className="table-cell text-center"><StatusBadge status={w.status} /></td>
                      <td className="table-cell text-center">
                        {w.status === 'pending' && (
                          <div className="flex gap-2 justify-center">
                            <button
                              onClick={() => setConfirmModal({ type: 'withdrawal', id: w.id, action: 'approve', label: `Approve ${w.amount} ETB withdrawal?` })}
                              className="text-xs bg-green-900/40 text-green-400 px-2 py-1 rounded-lg hover:bg-green-900/70">
                              Approve
                            </button>
                            <button
                              onClick={() => setConfirmModal({ type: 'withdrawal', id: w.id, action: 'reject', label: `Reject withdrawal?` })}
                              className="text-xs bg-red-900/40 text-red-400 px-2 py-1 rounded-lg hover:bg-red-900/70">
                              Reject
                            </button>
                          </div>
                        )}
                        {w.status === 'approved' && (
                          <button
                            onClick={() => setConfirmModal({ type: 'withdrawal', id: w.id, action: 'complete', label: `Mark as completed?` })}
                            className="text-xs bg-blue-900/40 text-blue-400 px-2 py-1 rounded-lg hover:bg-blue-900/70">
                            Complete
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {wPagination.pages > 1 && (
              <div className="flex justify-between items-center mt-4 pt-4 border-t border-navy-700">
                <button disabled={wPage <= 1} onClick={() => setWPage(p => p - 1)}
                  className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40">← Prev</button>
                <span className="text-sm text-gray-400">Page {wPage} / {wPagination.pages}</span>
                <button disabled={wPage >= wPagination.pages} onClick={() => setWPage(p => p + 1)}
                  className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40">Next →</button>
              </div>
            )}
          </div>
        )}

        {/* ── GAMES ── */}
        {tab === 'Games' && (
          <div className="card">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-navy-700">
                    <th className="table-header text-left">Session</th>
                    <th className="table-header text-left hidden sm:table-cell">Room</th>
                    <th className="table-header text-center">Players</th>
                    <th className="table-header text-right">Prize Pool</th>
                    <th className="table-header text-right hidden md:table-cell">Revenue</th>
                    <th className="table-header text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {games.map(g => (
                    <tr key={g.id} className="table-row">
                      <td className="table-cell">
                        <p className="font-medium text-white text-sm font-mono">{g.session_code}</p>
                        <p className="text-xs text-gray-500">
                          {g.numbers_called_count} numbers called
                          {g.is_demo && <span className="text-yellow-600 ml-1">(demo)</span>}
                        </p>
                      </td>
                      <td className="table-cell hidden sm:table-cell">
                        <p className="text-sm text-white">{g.room_name}</p>
                        <p className="text-xs text-gray-500 capitalize">{g.tier} · {g.entry_fee} ETB</p>
                      </td>
                      <td className="table-cell text-center">{g.total_players}</td>
                      <td className="table-cell text-right text-gold-400 font-bold">
                        {parseFloat(g.total_prize_pool || 0).toFixed(2)} ETB
                      </td>
                      <td className="table-cell text-right hidden md:table-cell text-green-400">
                        {parseFloat(g.platform_commission || 0).toFixed(2)} ETB
                      </td>
                      <td className="table-cell text-center"><StatusBadge status={g.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {gPagination.pages > 1 && (
              <div className="flex justify-between items-center mt-4 pt-4 border-t border-navy-700">
                <button disabled={gPage <= 1} onClick={() => setGPage(p => p - 1)}
                  className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40">← Prev</button>
                <span className="text-sm text-gray-400">Page {gPage} / {gPagination.pages}</span>
                <button disabled={gPage >= gPagination.pages} onClick={() => setGPage(p => p + 1)}
                  className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40">Next →</button>
              </div>
            )}
          </div>
        )}

        {/* ── AGENTS ── */}
        {tab === 'Agents' && (
          <div className="space-y-6">
            {/* Agent & Revenue Summary Cards */}
            {(() => {
              const totalDeposited = agentSummary?.total_deposited ?? agents.reduce((sum, a) => sum + parseFloat(a.total_deposited || 0), 0);
              const totalWithdrawn = agentSummary?.total_withdrawn ?? agents.reduce((sum, a) => sum + parseFloat(a.total_withdrawn || 0), 0);
              const totalNet = agentSummary?.total_net_revenue ?? (totalDeposited - totalWithdrawn);
              const platformRev = agentSummary?.total_platform_revenue ?? parseFloat(s?.total_platform_revenue || 0);
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <StatCard
                    label="Total Deposited"
                    value={`${parseFloat(totalDeposited).toFixed(2)} ETB`}
                    icon={<FaArrowDown />}
                    color="text-green-400"
                    sub="Collected by agents"
                  />
                  <StatCard
                    label="Total Withdrawn"
                    value={`${parseFloat(totalWithdrawn).toFixed(2)} ETB`}
                    icon={<FaArrowUp />}
                    color="text-red-400"
                    sub="Paid out by agents"
                  />
                  <StatCard
                    label="Agent Net (On Hand)"
                    value={`${parseFloat(totalNet).toFixed(2)} ETB`}
                    icon={<FaCoins />}
                    color="text-gold-400"
                    sub="Deposited − Withdrawn"
                  />
                  <StatCard
                    label="Platform Revenue"
                    value={`${parseFloat(platformRev).toFixed(2)} ETB`}
                    icon={<FaChartBar />}
                    color="text-emerald-400"
                    sub="Game commission revenue"
                  />
                </div>
              );
            })()}

            <div className="card">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="font-bold text-white">Payment Agents</h2>
                  <p className="text-xs text-gray-400">Track deposits collected, withdrawals paid out, and net cash held by each TeleBirr agent</p>
                </div>
                <button
                  onClick={() => setShowAddAgent(true)}
                  className="btn-primary text-sm py-2 px-4 inline-flex items-center gap-2"
                >
                  <FaPlus size={12} /> Add Agent
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-navy-700">
                      <th className="table-header text-left">Agent</th>
                      <th className="table-header text-left hidden lg:table-cell">Payment Method</th>
                      <th className="table-header text-right">Deposited</th>
                      <th className="table-header text-right">Withdrawn</th>
                      <th className="table-header text-right">Net / On Hand</th>
                      <th className="table-header text-center hidden sm:table-cell">Online</th>
                      <th className="table-header text-center">Status</th>
                      <th className="table-header text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {agents.map(a => {
                      const depAmt = parseFloat(a.total_deposited || 0);
                      const witAmt = parseFloat(a.total_withdrawn || 0);
                      const netAmt = parseFloat(a.net_revenue ?? (depAmt - witAmt));
                      return (
                        <tr key={a.id} className="table-row">
                          <td className="table-cell">
                            <p className="font-medium text-white text-sm">{a.display_name}</p>
                            <p className="text-xs text-gray-500">{a.agent_code} · {a.phone_number}</p>
                          </td>
                          <td className="table-cell hidden lg:table-cell text-sm text-gray-300">
                            <div className="flex items-center gap-2">
                              <span>{a.payment_method}</span>
                              <CopyButton value={a.payment_account || a.phone_number} />
                            </div>
                          </td>
                          <td className="table-cell text-right">
                            <p className="text-green-400 font-bold text-sm">{depAmt.toFixed(2)} ETB</p>
                            <p className="text-xs text-gray-500">{a.approved_deposits || 0} approved</p>
                          </td>
                          <td className="table-cell text-right">
                            <p className="text-red-400 font-bold text-sm">{witAmt.toFixed(2)} ETB</p>
                            <p className="text-xs text-gray-500">{a.completed_withdrawals || 0} paid</p>
                          </td>
                          <td className="table-cell text-right">
                            <p className={`font-black text-sm ${netAmt >= 0 ? 'text-gold-400' : 'text-orange-400'}`}>
                              {netAmt.toFixed(2)} ETB
                            </p>
                            <p className="text-xs text-gray-500">in hand</p>
                          </td>
                          <td className="table-cell text-center hidden sm:table-cell">
                            <span className={`w-2.5 h-2.5 rounded-full inline-block ${a.is_online ? 'bg-green-400 animate-pulse' : 'bg-gray-600'}`} />
                          </td>
                          <td className="table-cell text-center">
                            <StatusBadge status={a.is_active ? 'active' : 'suspended'} />
                          </td>
                          <td className="table-cell text-center">
                            <button
                              onClick={() => handleToggleAgentStatus(a)}
                              disabled={processing}
                              className={`text-xs px-2.5 py-1 rounded-lg transition-colors ${
                                a.is_active
                                  ? 'bg-orange-900/40 text-orange-400 hover:bg-orange-900/70'
                                  : 'bg-green-900/40 text-green-400 hover:bg-green-900/70'
                              }`}
                            >
                              {a.is_active ? 'Suspend' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── SETTINGS ── */}
        {tab === 'Settings' && (
          <div className="card">
            <h2 className="font-bold text-white mb-5 flex items-center gap-2">
              <FaCog className="text-gray-400" /> Platform Settings
            </h2>
            <div className="space-y-3">
              {settings.map(s => (
                <div key={s.key} className="flex items-center justify-between py-3 border-b border-navy-700 last:border-0">
                  <div>
                    <p className="text-sm font-medium text-white font-mono">{s.key}</p>
                    {s.description && <p className="text-xs text-gray-500">{s.description}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-gold-400">{s.value}</span>
                    {s.key === 'demo_bots_enabled' ? (
                      <button
                        type="button"
                        disabled={processing}
                        onClick={handleToggleDemoBots}
                        className={`text-xs px-2.5 py-1 rounded-lg font-bold transition-colors ${
                          s.value === 'true'
                            ? 'bg-red-900/50 text-red-200 hover:bg-red-800/70'
                            : 'bg-[#49b675] text-white hover:bg-[#3ca366]'
                        }`}
                      >
                        {s.value === 'true' ? 'Turn OFF' : 'Turn ON'}
                      </button>
                    ) : (
                      <button
                        onClick={() => setSettingEdit({ key: s.key, value: s.value })}
                        className="text-xs bg-navy-900 border border-navy-600 px-2 py-1 rounded-lg text-gray-400 hover:text-white hover:border-gold-500">
                        Edit
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* ── Confirm action modal ── */}
      <Modal isOpen={!!confirmModal} onClose={() => setConfirmModal(null)} title="Confirm Action">
        {confirmModal && (
          <div className="space-y-5">
            <p className="text-gray-300">{confirmModal.label}</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmModal(null)} className="btn-secondary flex-1">Cancel</button>
              <button
                disabled={processing}
                onClick={() => {
                  if (confirmModal.type === 'player') handlePlayerStatus(confirmModal.id, confirmModal.action);
                  if (confirmModal.type === 'withdrawal') handleWithdrawal(confirmModal.id, confirmModal.action);
                  if (confirmModal.type === 'resetBalances') handleResetAllBalances();
                }}
                className="btn-primary flex-1">
                {processing ? 'Processing…' : 'Confirm'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Balance Adjustment modal ── */}
      <Modal isOpen={!!balanceModal} onClose={() => setBalanceModal(null)} title="Adjust Player Balance">
        {balanceModal && (
          <form onSubmit={handleBalanceAdjust} className="space-y-5">
            <div className="bg-navy-900 rounded-xl p-3">
              <p className="text-xs text-gray-400">Player</p>
              <p className="text-white font-bold">{balanceModal.full_name}</p>
              <p className="text-xs text-gray-500">{balanceModal.player_id}</p>
              <p className="text-xs text-gray-400 mt-1">Current balance: <span className="text-gold-400 font-bold">{parseFloat(balanceModal.balance || 0).toFixed(2)} ETB</span></p>
            </div>
            <div>
              <label className="label">Amount (ETB)</label>
              <input
                type="number" step="0.01" placeholder="e.g. 100 to add, -50 to deduct"
                value={balanceForm.amount}
                onChange={e => setBalanceForm({ ...balanceForm, amount: e.target.value })}
                className="input-field" required
              />
              <p className="text-xs text-gray-500 mt-1">Use positive to add, negative to deduct (e.g. -100)</p>
            </div>
            <div>
              <label className="label">Reason / Note (optional)</label>
              <input
                type="text" placeholder="e.g. Deposit correction, bonus, refund…"
                value={balanceForm.note}
                onChange={e => setBalanceForm({ ...balanceForm, note: e.target.value })}
                className="input-field"
              />
            </div>
            <div className="flex gap-3">
              <button type="button" onClick={() => setBalanceModal(null)} className="btn-secondary flex-1">Cancel</button>
              <button type="submit" disabled={processing} className="btn-primary flex-1">
                {processing ? 'Processing…' : 'Apply Adjustment'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ── Edit setting modal ── */}
      <Modal isOpen={!!settingEdit} onClose={() => setSettingEdit(null)} title="Edit Setting">
        {settingEdit && (
          <div className="space-y-5">
            <div>
              <label className="label font-mono text-gold-400">{settingEdit.key}</label>
              <input
                type="text"
                value={settingEdit.value}
                onChange={e => setSettingEdit({ ...settingEdit, value: e.target.value })}
                className="input-field"
              />
            </div>
            <div className="flex gap-3">
              <button onClick={() => setSettingEdit(null)} className="btn-secondary flex-1">Cancel</button>
              <button onClick={handleSaveSetting} disabled={processing} className="btn-primary flex-1">
                {processing ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Add Agent modal ── */}
      <Modal isOpen={showAddAgent} onClose={() => setShowAddAgent(false)} title="Add Payment Agent" maxWidth="max-w-lg">
        <form onSubmit={handleCreateAgent} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Full Name *</label>
              <input
                type="text"
                placeholder="e.g. Dawit Tadesse"
                value={agentForm.full_name}
                onChange={e => setAgentForm({ ...agentForm, full_name: e.target.value })}
                className="input-field"
                required
              />
            </div>
            <div>
              <label className="label">Display Name</label>
              <input
                type="text"
                placeholder="Shown to players (optional)"
                value={agentForm.display_name}
                onChange={e => setAgentForm({ ...agentForm, display_name: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Phone Number (Login) *</label>
              <input
                type="tel"
                placeholder="+251911000002"
                value={agentForm.phone_number}
                onChange={e => setAgentForm({ ...agentForm, phone_number: e.target.value })}
                className="input-field"
                required
              />
            </div>
            <div>
              <label className="label">Password (min 8 chars) *</label>
              <input
                type="password"
                minLength={8}
                placeholder="Agent password"
                value={agentForm.password}
                onChange={e => setAgentForm({ ...agentForm, password: e.target.value })}
                className="input-field"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">TeleBirr Account Number</label>
              <input
                type="text"
                placeholder="Defaults to phone number"
                value={agentForm.payment_account}
                onChange={e => setAgentForm({ ...agentForm, payment_account: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label">Daily Limit (ETB)</label>
              <input
                type="number"
                min="1"
                value={agentForm.daily_limit}
                onChange={e => setAgentForm({ ...agentForm, daily_limit: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="label">Email (optional)</label>
            <input
              type="email"
              placeholder="agent@ethiobingo.com"
              value={agentForm.email}
              onChange={e => setAgentForm({ ...agentForm, email: e.target.value })}
              className="input-field"
            />
          </div>

          <div>
            <label className="label">TeleBirr Payment Instructions (optional)</label>
            <textarea
              rows={2}
              placeholder="Auto-generated if left blank"
              value={agentForm.payment_instructions}
              onChange={e => setAgentForm({ ...agentForm, payment_instructions: e.target.value })}
              className="input-field resize-none"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => setShowAddAgent(false)} className="btn-secondary flex-1">Cancel</button>
            <button type="submit" disabled={processing} className="btn-primary flex-1">
              {processing ? 'Creating…' : 'Create Agent'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

