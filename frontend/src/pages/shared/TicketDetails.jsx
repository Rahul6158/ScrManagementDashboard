import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, GitBranch, History, Pencil, Save, X } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';

export function TicketDetails() {
  const { recordId } = useParams();
  const navigate = useNavigate();
  const { dropdowns } = useAuth();
  const toast = useToast();

  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(null);

  const options = dropdowns?.options || {};
  const employees = dropdowns?.employees || [];

  const loadDetails = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getTicketDetails(decodeURIComponent(recordId));
      setDetails(res);
      setForm(res.record);
    } catch (err) {
      toast.error(err.message || 'Failed to load file details.');
    } finally {
      setLoading(false);
    }
  }, [recordId, toast]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      await api.updateRecord({
        ...form,
        directEdit: true,
        modificationReason: 'Edited from File Details view',
      });
      toast.success(`Updated file ${form.fileNo} in data sheet.`);
      setEditing(false);
      await loadDetails();
    } catch (err) {
      toast.error(err.message || 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto bg-white rounded-xl border border-slate-200 p-8 animate-pulse space-y-4">
        <div className="h-6 bg-slate-200 rounded w-1/3" />
        <div className="grid grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="h-14 bg-slate-100 rounded" />)}
        </div>
      </div>
    );
  }

  if (!details?.record) {
    return (
      <div className="max-w-5xl mx-auto">
        <EmptyState title="File record not found" description="The requested file record does not exist." />
      </div>
    );
  }

  const { record: r, relatedActivities = [], auditLogs = [] } = details;

  const fields = [
    ['File Number', r.fileNo],
    ['Ticket / Tracker No.', r.ticketNo || '—'],
    ['Record ID', r.recordId],
    ['Permit Type', r.permitType],
    ['Application', r.application || '—'],
    ['Proposal Category', r.proposalCategory || '—'],
    ['Support Reason', r.supportReason || '—'],
    ['Supported By', r.supportedBy],
    ['Assigned To', r.assignedTo || '—'],
    ['File Status', r.fileStatus],
    ['Start Date & Time', `${r.startDate} ${r.startTime}`.trim() || '—'],
    ['End Date & Time', `${r.endDate} ${r.endTime}`.trim() || '—'],
    ['Total Hours', r.totalHours !== '' && r.totalHours !== null ? `${r.totalHours} hrs` : '—'],
    ['Resubmission Count', String(r.resubmissionCount ?? 0)],
    ['Activity Type', r.activityType || 'Initial'],
    ['Parent Record ID', r.parentRecordId || '—'],
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <div className="flex items-center gap-2">
          <StatusBadge status={r.fileStatus} />
          <SLABadge sla={r.sla} breached={r.slaBreached} compliant={r.slaCompliant} />
        </div>
      </div>

      {/* Main File Details Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <div className="border-b border-slate-200 pb-4 mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">File No: {r.fileNo}</h2>
            <p className="text-xs text-slate-500 font-mono">
              Ticket No: {r.ticketNo || '—'} · Record ID: {r.recordId}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {r.pendingAgingHours !== null && r.pendingAgingHours !== undefined && (
              <span className="text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1 rounded-full">
                Pending Aging: {r.pendingAgingHours} hrs
              </span>
            )}
            {!editing ? (
              <button
                type="button"
                onClick={() => { setForm(r); setEditing(true); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-xs"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
            )}
          </div>
        </div>

        {editing && form ? (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">File No.</label>
                <input
                  type="text"
                  value={form.fileNo}
                  onChange={(e) => setForm({ ...form, fileNo: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ticket / Tracker No.</label>
                <input
                  type="text"
                  value={form.ticketNo || ''}
                  onChange={(e) => setForm({ ...form, ticketNo: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Permit Type</label>
                <select
                  value={form.permitType}
                  onChange={(e) => setForm({ ...form, permitType: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {(options['Permit Type'] || []).map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">File Status</label>
                <select
                  value={form.fileStatus}
                  onChange={(e) => setForm({ ...form, fileStatus: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {(options['File Status'] || ['Pending', 'In Progress', 'Resolved']).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Supported By</label>
                <select
                  value={form.supportedBy}
                  onChange={(e) => setForm({ ...form, supportedBy: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {employees.map((e) => <option key={e.name} value={e.name}>{e.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned To</label>
                <select
                  value={form.assignedTo || ''}
                  onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Unassigned</option>
                  {employees.map((e) => <option key={e.name} value={e.name}>{e.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Support Reason</label>
                <select
                  value={form.supportReason || ''}
                  onChange={(e) => setForm({ ...form, supportReason: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Select Reason</option>
                  {(options['Scrutiny Support Reason'] || []).map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  value={form.startDate || ''}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
                <input
                  type="time"
                  value={form.startTime || ''}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">End Date</label>
                <input
                  type="date"
                  value={form.endDate || ''}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">End Time</label>
                <input
                  type="time"
                  value={form.endTime || ''}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Resubmission Count</label>
                <input
                  type="number"
                  min="0"
                  value={form.resubmissionCount ?? 0}
                  onChange={(e) => setForm({ ...form, resubmissionCount: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
                <textarea
                  rows={3}
                  value={form.remarks || ''}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-xs disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Updating...' : 'Save Changes'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
              {fields.map(([label, val]) => (
                <div key={label} className="border-b border-slate-100 pb-2">
                  <dt className="text-xs font-medium text-slate-500">{label}</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-slate-900 break-words">{val}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-5 bg-slate-50 rounded-lg border border-slate-200 p-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block mb-1">
                Remarks
              </span>
              <p className="text-sm text-slate-800 whitespace-pre-wrap">{r.remarks || 'No remarks recorded.'}</p>
            </div>
          </>
        )}
      </div>

      {/* Related Support Activities */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-blue-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Related File Activities ({relatedActivities.length})
          </h3>
        </div>
        {relatedActivities.length === 0 ? (
          <div className="p-5 text-xs text-slate-500">No linked activities found for this file.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">File No.</th>
                  <th className="px-4 py-2.5 font-semibold">Activity Type</th>
                  <th className="px-4 py-2.5 font-semibold">Supported By</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold">Hours</th>
                  <th className="px-4 py-2.5 font-semibold">Start Date</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {relatedActivities.map((act) => (
                  <tr key={act.recordId} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{act.fileNo}</td>
                    <td className="px-4 py-2.5 text-slate-700">{act.activityType || 'Initial'}</td>
                    <td className="px-4 py-2.5 text-slate-700">{act.supportedBy}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={act.fileStatus} /></td>
                    <td className="px-4 py-2.5 tabular-nums">{act.totalHours !== '' && act.totalHours !== null ? `${act.totalHours}h` : '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600">{act.startDate}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Link to={`/tickets/${encodeURIComponent(act.recordId)}`} className="text-xs font-semibold text-blue-600 hover:underline">
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Audit Log History */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <History className="h-4 w-4 text-slate-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Audit Log History ({auditLogs.length})
          </h3>
        </div>
        {auditLogs.length === 0 ? (
          <div className="p-5 text-xs text-slate-500">No audit history recorded for this file yet.</div>
        ) : (
          <div className="divide-y divide-slate-200">
            {auditLogs.map((log) => (
              <div key={log.logId} className="p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 text-xs font-semibold">
                      {log.action}
                    </span>
                    <span className="text-xs font-medium text-slate-700">{log.user}</span>
                  </div>
                  <span className="text-xs text-slate-400 font-mono">{log.timestamp}</span>
                </div>
                {log.reason && <p className="mt-1.5 text-xs text-slate-600">Reason: {log.reason}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
