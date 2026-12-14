import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Users, CheckCircle2, Clock, FolderKanban, X, Eye } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { KpiCard } from '../../components/common/KpiCard';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { CustomSelect } from '../../components/common/CustomSelect';

export function EngineerWorkbench() {
  const { hasAction, dropdowns } = useAuth();
  const toast = useToast();

  const [data, setData] = useState({
    myTickets: [],
    teamCounts: { total: 0, today: 0, resolved: 0, pending: 0 },
    colleagueSummary: [],
  });
  const [loading, setLoading] = useState(true);

  const [reassignTarget, setReassignTarget] = useState(null);
  const [toUser, setToUser] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const employees = dropdowns?.employees || [];

  const loadWorkbench = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getEngineerDashboard();
      setData(res);
    } catch (err) {
      toast.error(err.message || 'Failed to load engineer workbench.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadWorkbench();
  }, [loadWorkbench]);

  const submitReassign = async (e) => {
    e.preventDefault();
    if (!reassignTarget) return;
    if (!toUser.trim()) {
      toast.error('Please select a colleague to assign this file to.');
      return;
    }
    if (reason.trim().length < 5) {
      toast.error('Mandatory reassignment reason must be at least 5 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await api.reassignTicket({
        recordId: reassignTarget.recordId,
        toUser: toUser.trim(),
        reason: reason.trim(),
      });
      toast.success(`Reassigned ${reassignTarget.fileNo} to ${toUser.trim()} (Owner notified).`);
      setReassignTarget(null);
      setToUser('');
      setReason('');
      await loadWorkbench();
    } catch (err) {
      toast.error(err.message || 'Reassignment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#141414]">My Support Workbench</h2>
        <p className="text-sm text-[#57534E] mt-0.5">
          Monitor and act on your assigned files, reassign with reason, and view overall team workload.
        </p>
      </div>

      {/* Team-Wide Sanitized Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Team Total Tickets"
          value={data.teamCounts?.total ?? 0}
          subtitle="All scrutiny tickets"
          icon={FolderKanban}
          tone="blue"
          loading={loading}
        />
        <KpiCard
          title="Tickets Today"
          value={data.teamCounts?.today ?? 0}
          subtitle="Logged today"
          icon={Clock}
          tone="indigo"
          loading={loading}
        />
        <KpiCard
          title="Team Resolved"
          value={data.teamCounts?.resolved ?? 0}
          subtitle="Completed tickets"
          icon={CheckCircle2}
          tone="green"
          loading={loading}
        />
        <KpiCard
          title="Team Pending"
          value={data.teamCounts?.pending ?? 0}
          subtitle="Awaiting completion"
          icon={Clock}
          tone="orange"
          loading={loading}
        />
      </div>

      {/* Personal Assigned / Handled Files */}
      <div className="bg-white rounded-2xl border border-[#DFD6C5] shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div>
            <h3 className="text-base font-bold text-[#141414]">
              My Assigned &amp; Handled Files ({data.myTickets.length})
            </h3>
            <p className="text-xs text-[#57534E]">
              Inspect your files or reassign to a colleague (automatically notifies the Owner).
            </p>
          </div>
          {hasAction('UPDATE_OWN_TICKET') && (
            <Link
              to="/entry"
              className="px-3.5 py-1.5 rounded-lg bg-[#141414] text-[#FAF7F2] text-xs font-semibold hover:bg-[#27272A]"
            >
              Open Data Management
            </Link>
          )}
        </div>

        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-10 bg-slate-100 rounded" />)}
          </div>
        ) : data.myTickets.length === 0 ? (
          <div className="p-6"><EmptyState title="No files assigned to you yet" /></div>
        ) : (
          <div className="overflow-x-auto max-h-[420px] custom-scrollbar">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-4 py-3 font-semibold">File No.</th>
                  <th className="px-4 py-3 font-semibold">Ticket No.</th>
                  <th className="px-4 py-3 font-semibold">Permit</th>
                  <th className="px-4 py-3 font-semibold">Support Reason</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">SLA</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.myTickets.slice(0, 100).map((t) => (
                  <tr key={t.recordId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-[#141414] whitespace-nowrap">{t.fileNo}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{t.ticketNo || '—'}</td>
                    <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">{t.permitType || '—'}</td>
                    <td className="px-4 py-3 text-slate-600 max-w-[220px] truncate" title={t.supportReason}>
                      {t.supportReason || '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={t.fileStatus} activityType={t.activityType} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <SLABadge sla={t.sla} breached={t.slaBreached} compliant={t.slaCompliant} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <Link
                        to={`/tickets/${encodeURIComponent(t.recordId)}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </Link>
                      {hasAction('REASSIGN_OWN_TICKET') && (
                        <button
                          type="button"
                          onClick={() => {
                            setToUser('');
                            setReason('');
                            setReassignTarget(t);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Reassign
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Sanitized Colleague Workload Summary */}
      <div className="bg-white rounded-2xl border border-[#DFD6C5] p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-3">
          <Users className="h-4 w-4 text-[#141414]" />
          <h3 className="text-base font-bold text-[#141414]">Colleague Workload Summary</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(data.colleagueSummary || []).map((c) => (
            <div
              key={c.employeeName}
              className="p-3.5 rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/60"
            >
              <div className="font-bold text-sm text-[#141414]">{c.employeeName}</div>
              <div className="text-xs text-[#57534E] mt-1.5 flex justify-between tabular-nums">
                <span>Total: <strong className="text-[#141414]">{c.totalHandled}</strong></span>
                <span className="text-emerald-700 font-semibold">Resolved: {c.resolved}</span>
                <span className="text-amber-700 font-semibold">
                  Pending: {c.pending + (c.inProgress || 0)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Mandatory-Reason Reassignment Modal */}
      {reassignTarget && (
        <div
          onClick={() => !submitting && setReassignTarget(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#DFD6C5]"
          >
            <div className="px-5 py-3.5 bg-[#FAF7F2] border-b border-[#E7E0D3] rounded-t-2xl flex items-center justify-between">
              <span className="font-bold text-sm text-[#141414]">
                Reassign File {reassignTarget.fileNo}
              </span>
              <button
                type="button"
                onClick={() => !submitting && setReassignTarget(null)}
                className="p-1 rounded-lg text-[#57534E] hover:bg-[#EFE9DD]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitReassign} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#141414] mb-1.5">
                  Assign To Colleague *
                </label>
                <CustomSelect
                  value={toUser}
                  onChange={setToUser}
                  options={employees.map((emp) => emp.name)}
                  placeholder="Select colleague"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#141414] mb-1.5">
                  Mandatory Reason (min 5 chars — alerts Owner) *
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason for handing over this file..."
                  className="w-full px-3 py-2 border-[1.5px] border-slate-300 bg-slate-50/70 rounded-lg text-sm focus:outline-none focus:bg-white focus:border-blue-600"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReassignTarget(null)}
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-[#141414] text-[#FAF7F2] text-xs font-semibold hover:bg-[#27272A] disabled:opacity-60"
                >
                  {submitting ? 'Reassigning...' : 'Confirm & Notify Owner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
