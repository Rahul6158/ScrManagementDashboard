import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderKanban,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
  Users,
  X,
  TrendingUp,
  TrendingDown,
  RotateCcw,
  Award,
  Calendar,
  BarChart3,
  Table2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LineChart,
  Line,
  LabelList,
} from 'recharts';
import { api, getCachedResult } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { KpiCard } from '../../components/common/KpiCard';
import { ChartCard } from '../../components/charts/ChartCard';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';

const KIND_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#6366f1', '#0ea5e9', '#ec4899', '#14b8a6'];
const MONTHS_LIST = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CURRENT_YEAR = String(new Date().getFullYear());

function toISODate(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function UnifiedDashboard() {
  const { dropdowns } = useAuth();
  const toast = useToast();

  const [datePreset, setDatePreset] = useState('all');
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    supportReason: '',
    application: '',
    permitType: '',
    fileStatus: '',
    supportedBy: '',
  });
  const [trendMode, setTrendMode] = useState('day'); // 'day' | 'month'
  const [kindMode, setKindMode] = useState('permit'); // 'permit' | 'reason'

  const [summary, setSummary] = useState(() => {
    const b = getCachedResult('getDashboardBundle', filters);
    return b?.summary || getCachedResult('getDashboardSummary', filters);
  });
  const [charts, setCharts] = useState(() => {
    const b = getCachedResult('getDashboardBundle', filters);
    return b?.charts || getCachedResult('getChartData', filters);
  });
  const [empAnalytics, setEmpAnalytics] = useState(() => {
    const b = getCachedResult('getDashboardBundle', filters);
    return b?.employeeAnalytics || getCachedResult('getEmployeeAnalytics', filters) || { supportPerformance: [], assignedPerformance: [] };
  });
  const [empTab, setEmpTab] = useState('supported');
  const [empViewMode, setEmpViewMode] = useState('table'); // 'table' | 'chart'
  const [selectedEmp, setSelectedEmp] = useState(null);
  const [empFiles, setEmpFiles] = useState([]);
  const [empFilesLoading, setEmpFilesLoading] = useState(false);
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [issueYear, setIssueYear] = useState(CURRENT_YEAR);
  const [loading, setLoading] = useState(() => !getCachedResult('getDashboardBundle', filters) && !getCachedResult('getDashboardSummary', filters));

  const options = dropdowns?.options || {};
  const employees = dropdowns?.employees || [];

  const loadData = useCallback(async () => {
    const cachedBundle = getCachedResult('getDashboardBundle', filters);
    if (cachedBundle) {
      setSummary(cachedBundle.summary);
      setCharts(cachedBundle.charts);
      setEmpAnalytics(cachedBundle.employeeAnalytics || { supportPerformance: [], assignedPerformance: [] });
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const bundle = await api.getDashboardBundle(filters);
      setSummary(bundle.summary);
      setEmpAnalytics(bundle.employeeAnalytics || { supportPerformance: [], assignedPerformance: [] });
      setCharts(bundle.charts);
    } catch (err) {
      toast.error(err.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [filters, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openEmployeeFiles = async (employeeName, roleType) => {
    if (selectedEmp && selectedEmp.name === employeeName && selectedEmp.roleType === roleType) {
      setSelectedEmp(null);
      return;
    }
    setSelectedEmp({ name: employeeName, roleType });
    setEmpFilesLoading(true);
    try {
      const payload = { ...filters, page: 1, pageSize: 50 };
      if (roleType === 'supported') payload.supportedBy = employeeName;
      else payload.assignedTo = employeeName;
      const res = await api.searchTicket(payload);
      setEmpFiles(res.items || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load employee files.');
    } finally {
      setEmpFilesLoading(false);
    }
  };

  const renderInlineFilesRow = (colSpan) => (
    <tr className="bg-blue-50/40">
      <td colSpan={colSpan} className="px-6 py-4">
        <div className="bg-white rounded-lg border border-blue-200 shadow-xs overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between bg-blue-50/60">
            <span className="text-xs font-bold text-slate-900">
              Files for {selectedEmp.name} ({selectedEmp.roleType === 'supported' ? 'Supported By' : 'Assigned To'})
            </span>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setSelectedEmp(null); }}
              className="p-1 rounded hover:bg-slate-200 text-slate-500"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {empFilesLoading ? (
            <div className="p-4 text-xs text-slate-500">Loading files...</div>
          ) : empFiles.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">No files found for this employee.</div>
          ) : (
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-2 font-semibold">File No.</th>
                    <th className="px-4 py-2 font-semibold">Permit Type</th>
                    <th className="px-4 py-2 font-semibold">Status</th>
                    <th className="px-4 py-2 font-semibold">Hours</th>
                    <th className="px-4 py-2 font-semibold">SLA</th>
                    <th className="px-4 py-2 font-semibold text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {empFiles.map((f) => (
                    <tr key={f.recordId} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-semibold text-slate-900">{f.fileNo}</td>
                      <td className="px-4 py-2 text-slate-600">{f.permitType}</td>
                      <td className="px-4 py-2"><StatusBadge status={f.fileStatus} /></td>
                      <td className="px-4 py-2 tabular-nums">{f.totalHours !== '' && f.totalHours !== null ? `${f.totalHours}h` : '—'}</td>
                      <td className="px-4 py-2"><SLABadge sla={f.sla} breached={f.slaBreached} compliant={f.slaCompliant} /></td>
                      <td className="px-4 py-2 text-right">
                        <Link to={`/tickets/${encodeURIComponent(f.recordId)}`} className="font-semibold text-blue-600 hover:underline">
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
      </td>
    </tr>
  );

  const kpis = summary?.kpis || {};
  const recent = summary?.recentSubmissions || [];
  const dailyData = charts?.dailyVolume || [];
  const monthlyData = charts?.monthlyTrends || [];

  const filesPerDayAvg = useMemo(() => {
    if (dailyData.length === 0) return 0;
    const sum = dailyData.reduce((acc, d) => acc + (d.received || 0), 0);
    return Math.round((sum / dailyData.length) * 10) / 10;
  }, [dailyData]);

  const trendSeries = trendMode === 'day' ? dailyData : monthlyData;
  const trendDelta = useMemo(() => {
    if (trendSeries.length < 2) return null;
    const prev = trendSeries[trendSeries.length - 2]?.received || 0;
    const curr = trendSeries[trendSeries.length - 1]?.received || 0;
    const diff = curr - prev;
    return { diff, up: diff >= 0 };
  }, [trendSeries]);

  const sortedSupportEmployees = useMemo(() => {
    return [...(empAnalytics.supportPerformance || [])].sort((a, b) => {
      if (b.productivityIndex !== a.productivityIndex) return b.productivityIndex - a.productivityIndex;
      return b.resolvedTickets - a.resolvedTickets;
    });
  }, [empAnalytics.supportPerformance]);

  const kindData = kindMode === 'permit'
    ? (charts?.permitTypeDistribution || [])
    : (charts?.supportReasonDistribution || []);

  const issueTypes = charts?.supportReasonDistribution || [];
  const issueTotal = useMemo(
    () => issueTypes.reduce((sum, item) => sum + (item.value || 0), 0),
    [issueTypes]
  );
  const issueMonthlyMap = charts?.issueMonthlyBreakdown || {};
  const issueMonthlyByYear = charts?.issueMonthlyByYear || {};
  const availableYears = useMemo(() => {
    const base = new Set(['2025', '2026', '2027', CURRENT_YEAR, ...(charts?.availableYears || [])]);
    return Array.from(base).sort();
  }, [charts?.availableYears]);
  const selectedIssueMonths = useMemo(() => {
    if (!selectedIssue) return [];
    if (issueYear === 'all') {
      return issueMonthlyMap[selectedIssue.name] || MONTHS_LIST.map((m) => ({ month: m, count: 0 }));
    }
    return (
      issueMonthlyByYear[selectedIssue.name]?.[issueYear] ||
      MONTHS_LIST.map((m) => ({ month: m, count: 0 }))
    );
  }, [selectedIssue, issueYear, issueMonthlyMap, issueMonthlyByYear]);
  const selectedIssueYearTotal = useMemo(
    () => selectedIssueMonths.reduce((sum, m) => sum + (m.count || 0), 0),
    [selectedIssueMonths]
  );

  const hasFilters = Object.values(filters).some(Boolean);

  const handlePresetChange = (preset) => {
    setDatePreset(preset);
    const now = new Date();
    const today = toISODate(now);

    if (preset === 'all') {
      setFilters((f) => ({ ...f, startDate: '', endDate: '' }));
    } else if (preset === 'today') {
      setFilters((f) => ({ ...f, startDate: today, endDate: today }));
    } else if (preset === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      const yStr = toISODate(y);
      setFilters((f) => ({ ...f, startDate: yStr, endDate: yStr }));
    } else if (preset === 'last7') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      setFilters((f) => ({ ...f, startDate: toISODate(d), endDate: today }));
    } else if (preset === 'last30') {
      const d = new Date(now);
      d.setDate(d.getDate() - 29);
      setFilters((f) => ({ ...f, startDate: toISODate(d), endDate: today }));
    } else if (preset === 'thisMonth') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      setFilters((f) => ({ ...f, startDate: toISODate(first), endDate: today }));
    } else if (preset === 'lastMonth') {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last = new Date(now.getFullYear(), now.getMonth(), 0);
      setFilters((f) => ({ ...f, startDate: toISODate(first), endDate: toISODate(last) }));
    } else if (preset === 'customDate') {
      setFilters((f) => ({ ...f, startDate: f.startDate || today, endDate: f.startDate || today }));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Quick Date Preset Dropdown */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#141414]">Workflow Performance Dashboard</h2>
            <p className="text-sm text-[#57534E] mt-0.5">
              Overview of application volumes, permit categories, processing trends, and staff performance
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 bg-[#FFFDF9] border border-[#E7E0D3] rounded-xl px-3 py-2 shadow-xs">
              <Calendar className="h-4 w-4 text-[#57534E] shrink-0" />
              <select
                value={datePreset}
                onChange={(e) => handlePresetChange(e.target.value)}
                aria-label="Date range preset"
                className="text-xs sm:text-sm font-semibold text-[#141414] bg-transparent focus:outline-none cursor-pointer"
              >
                <option value="all">All Time</option>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="last7">Last 7 Days</option>
                <option value="last30">Last 30 Days</option>
                <option value="thisMonth">This Month</option>
                <option value="lastMonth">Last Month</option>
                <option value="customDate">Custom Date</option>
                <option value="customRange">Custom Range</option>
              </select>
            </div>

            {datePreset === 'customDate' && (
              <input
                type="date"
                value={filters.startDate}
                onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value, endDate: e.target.value }))}
                className="text-xs sm:text-sm border border-[#E7E0D3] bg-[#FFFDF9] rounded-xl px-3 py-2 shadow-xs"
              />
            )}

            {datePreset === 'customRange' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={filters.startDate}
                  onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
                  aria-label="Range start date"
                  className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-xl px-2.5 py-2 shadow-xs"
                />
                <span className="text-xs text-[#57534E]">to</span>
                <input
                  type="date"
                  value={filters.endDate}
                  onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
                  aria-label="Range end date"
                  className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-xl px-2.5 py-2 shadow-xs"
                />
              </div>
            )}

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setDatePreset('all');
                  setFilters({
                    startDate: '',
                    endDate: '',
                    supportReason: '',
                    application: '',
                    permitType: '',
                    fileStatus: '',
                    supportedBy: '',
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#44403C] bg-[#FFFDF9] border border-[#E7E0D3] hover:bg-[#EFE9DD]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Compact Single-Line Filter Bar */}
        <div className="bg-[#FFFDF9] rounded-xl border border-[#E7E0D3] px-3 py-2 shadow-xs flex flex-wrap lg:flex-nowrap items-center gap-2">
          <select
            aria-label="Application Type"
            value={filters.application}
            onChange={(e) => setFilters({ ...filters, application: e.target.value })}
            className="flex-1 min-w-[140px] text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
          >
            <option value="">Application Type: All</option>
            {(options['Application'] || []).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>

          <select
            aria-label="Permit Category"
            value={filters.permitType}
            onChange={(e) => setFilters({ ...filters, permitType: e.target.value })}
            className="flex-1 min-w-[140px] text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
          >
            <option value="">Permit Category: All</option>
            {(options['Permit Type'] || []).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>

          <select
            aria-label="Processing Status"
            value={filters.fileStatus}
            onChange={(e) => setFilters({ ...filters, fileStatus: e.target.value })}
            className="flex-1 min-w-[140px] text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
          >
            <option value="">Processing Status: All</option>
            {(options['File Status'] || ['Pending', 'In Progress', 'Resolved', 'On Hold']).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>

          <select
            aria-label="Support Reason"
            value={filters.supportReason}
            onChange={(e) => setFilters({ ...filters, supportReason: e.target.value })}
            className="flex-1 min-w-[160px] text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
          >
            <option value="">Support Reason: All</option>
            {(options['Scrutiny Support Reason'] || []).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>

          <select
            aria-label="Assigned Employee"
            value={filters.supportedBy}
            onChange={(e) => setFilters({ ...filters, supportedBy: e.target.value })}
            className="flex-1 min-w-[140px] text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
          >
            <option value="">Assigned Employee: All</option>
            {employees.map((e) => (
              <option key={e.name} value={e.name}>{e.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* 5 Colored KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard
          title="Total Applications"
          value={kpis.totalTickets ?? 0}
          subtitle={`${filesPerDayAvg} applications / day avg`}
          description="Total distinct application support records matching your active date and category filters, including initial entries and linked follow-up activities."
          icon={FolderKanban}
          tone="blue"
          loading={loading}
        />
        <KpiCard
          title="Completed Applications"
          value={kpis.resolvedTickets ?? 0}
          subtitle={`${kpis.resolutionRate ?? 0}% completion rate`}
          description="Total applications marked as Resolved. The completion rate is calculated as Completed Applications divided by Total Applications."
          icon={CheckCircle2}
          tone="green"
          loading={loading}
        />
        <KpiCard
          title="Pending Applications"
          value={kpis.pendingTickets ?? 0}
          subtitle={`${kpis.totalResubmissions ?? 0} total resubmissions`}
          description="Applications currently in Pending or On Hold status awaiting processing, along with the cumulative resubmission count across filtered records."
          icon={Clock}
          tone="orange"
          loading={loading}
        />
        <KpiCard
          title="Applications In Progress"
          value={kpis.inProgressTickets ?? 0}
          subtitle={`Average Resolution Time: ${kpis.avgResolutionTime ?? 0}h`}
          description="Applications actively being processed. Average Resolution Time represents the mean duration (in hours) across all completed applications."
          icon={Loader2}
          tone="indigo"
          loading={loading}
        />
        <KpiCard
          title="SLA Compliance"
          value={`${kpis.slaAchievementPct ?? 0}%`}
          subtitle={`${kpis.slaBreachedTickets ?? 0} Applications Breached SLA`}
          description="Percentage of completed applications resolved within the target SLA threshold (under 8 hours). Unfinished applications are tracked separately and never counted as SLA successes."
          icon={ShieldCheck}
          tone={kpis.slaBreachedTickets > 0 && kpis.slaAchievementPct < 80 ? 'red' : 'green'}
          loading={loading}
        />
      </div>

      {/* Type of Issue & Count Table + Side-by-Side Visualization */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Type of Issue & Count Table */}
        <div className="bg-white rounded-xl border border-[#E7E0D3] shadow-xs overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#141414]">Type of Issue &amp; Count</h3>
              <p className="text-xs text-[#57534E] mt-0.5">
                Click any issue type to view its full-year (Jan–Dec) monthly breakdown
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#FAF7F2] border border-[#E7E0D3] text-[#141414]">
              {issueTypes.length} Categories
            </span>
          </div>

          {loading ? (
            <div className="p-5 space-y-2.5 animate-pulse">
              {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-9 bg-slate-100 rounded" />)}
            </div>
          ) : issueTypes.length === 0 ? (
            <div className="p-6"><EmptyState title="No issue types found" /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Issue Type</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Count</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {issueTypes.map((item) => {
                    const pct = issueTotal > 0 ? Math.round((item.value / issueTotal) * 1000) / 10 : 0;
                    return (
                      <tr
                        key={item.name}
                        onClick={() => { setIssueYear(CURRENT_YEAR); setSelectedIssue(item); }}
                        title="Click for full-year monthly report"
                        className="cursor-pointer hover:bg-[#FAF7F2] transition-colors"
                      >
                        <td className="px-4 py-2.5 font-medium text-[#141414]">{item.name}</td>
                        <td className="px-4 py-2.5 text-right font-bold tabular-nums text-[#141414]">
                          {item.value}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-xs text-[#57534E]">
                          {pct}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Issue Type Visualization */}
        <div className="bg-white rounded-xl border border-[#E7E0D3] p-5 shadow-xs flex flex-col">
          <div className="mb-3">
            <h3 className="text-base font-bold text-[#141414]">Issue Type Visualization</h3>
            <p className="text-xs text-[#57534E] mt-0.5">
              Click any bar to inspect the Jan–Dec monthly report
            </p>
          </div>
          <div className="flex-1 min-h-[380px]">
            {loading ? (
              <div className="w-full h-full min-h-[380px] bg-slate-100 rounded-lg animate-pulse" />
            ) : issueTypes.length === 0 ? (
              <EmptyState title="No visualization data" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={issueTypes}
                  layout="vertical"
                  margin={{ top: 8, right: 40, left: 8, bottom: 22 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E0D3" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#44403C' }}
                    label={{ value: 'Application Count', position: 'insideBottom', offset: -12, fontSize: 11, fill: '#57534E' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={185}
                    interval={0}
                    tick={{ fontSize: 11, fill: '#141414' }}
                    tickFormatter={(v) => (v.length > 26 ? `${v.slice(0, 24)}...` : v)}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(79, 70, 229, 0.06)' }}
                    contentStyle={{ backgroundColor: '#FFFDF9', borderColor: '#E7E0D3', borderRadius: '10px', fontSize: '12px' }}
                  />
                  <Legend verticalAlign="top" height={28} />
                  <Bar
                    dataKey="value"
                    name="Applications"
                    fill="#4F46E5"
                    barSize={20}
                    radius={[0, 6, 6, 0]}
                    className="cursor-pointer"
                    onClick={(barData) => {
                      if (barData) {
                        setIssueYear(CURRENT_YEAR);
                        setSelectedIssue({ name: barData.name, value: barData.value });
                      }
                    }}
                  >
                    {issueTypes.map((entry, idx) => (
                      <Cell key={entry.name} fill={KIND_COLORS[idx % KIND_COLORS.length]} />
                    ))}
                    <LabelList dataKey="value" position="right" fontSize={11} fontWeight={600} fill="#141414" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Full Year Report Popup Modal for Selected Issue Type */}
      {selectedIssue && (
        <div
          onClick={() => setSelectedIssue(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FFFDF9] rounded-2xl border border-[#DFD6C5] shadow-2xl max-w-2xl w-full p-6 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E7E0D3] pb-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                  Full Year Monthly Report (Jan – Dec)
                </span>
                <h3 className="text-lg font-bold text-[#141414] mt-0.5">{selectedIssue.name}</h3>
                <p className="text-xs text-[#57534E]">
                  Total Applications ({issueYear === 'all' ? 'All Years' : issueYear}):{' '}
                  <strong className="text-[#141414]">{selectedIssueYearTotal}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Select Year"
                  value={issueYear}
                  onChange={(e) => setIssueYear(e.target.value)}
                  className="text-xs font-semibold text-[#141414] bg-white border border-[#DFD6C5] rounded-lg px-3 py-1.5 focus:outline-none focus:border-[#141414]"
                >
                  <option value="all">All Years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setSelectedIssue(null)}
                  className="p-1.5 rounded-lg text-[#57534E] hover:text-[#141414] hover:bg-[#EFE9DD]"
                  aria-label="Close popup"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 12-Month Breakdown Grid */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {selectedIssueMonths.map((m) => (
                <div
                  key={m.month}
                  className={`rounded-xl border p-2.5 text-center transition-colors ${
                    m.count > 0
                      ? 'bg-indigo-50/50 border-indigo-200'
                      : 'bg-[#FAF7F2]/60 border-[#E7E0D3]/70 opacity-65'
                  }`}
                >
                  <div className="text-[11px] font-semibold uppercase text-[#57534E]">{m.month}</div>
                  <div className={`mt-0.5 text-base font-bold tabular-nums ${m.count > 0 ? 'text-indigo-950' : 'text-[#57534E]'}`}>
                    {m.count}
                  </div>
                </div>
              ))}
            </div>

            {/* Monthly Bar Chart */}
            <div className="h-[240px] bg-white rounded-xl border border-[#E7E0D3] p-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={selectedIssueMonths} margin={{ top: 12, right: 12, left: 4, bottom: 18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E0D3" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 11, fill: '#44403C' }}
                    label={{ value: 'Month', position: 'insideBottom', offset: -10, fontSize: 11, fill: '#57534E' }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#44403C' }}
                    label={{ value: 'Count', angle: -90, position: 'insideLeft', offset: 4, fontSize: 11, fill: '#57534E' }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(79, 70, 229, 0.06)' }}
                    contentStyle={{ backgroundColor: '#FFFDF9', borderColor: '#E7E0D3', borderRadius: '10px', fontSize: '12px' }}
                  />
                  <Legend verticalAlign="top" height={26} />
                  <Bar dataKey="count" name="Monthly Applications" fill="#4F46E5" barSize={24} radius={[6, 6, 0, 0]}>
                    <LabelList dataKey="count" position="top" fontSize={10} fontWeight={600} fill="#4F46E5" formatter={(v) => (v > 0 ? v : '')} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedIssue(null)}
                className="px-4 py-2 rounded-lg bg-[#141414] text-[#FAF7F2] text-xs font-semibold hover:bg-[#27272A]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Employee Performance Main Section (Top 5 in Green) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-600" />
              Employee Performance
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ranked by balanced productivity & SLA compliance. Click any employee to inspect their files.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-[#EFE9DD] p-1 rounded-lg border border-[#DFD6C5]">
              <button
                type="button"
                onClick={() => setEmpViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold ${
                  empViewMode === 'table'
                    ? 'bg-[#141414] text-[#FAF7F2]'
                    : 'text-[#57534E] hover:text-[#141414]'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Table
              </button>
              <button
                type="button"
                onClick={() => setEmpViewMode('chart')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold ${
                  empViewMode === 'chart'
                    ? 'bg-[#141414] text-[#FAF7F2]'
                    : 'text-[#57534E] hover:text-[#141414]'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Visualization
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-10 bg-slate-100 rounded" />)}
          </div>
        ) : empViewMode === 'chart' ? (
          empTab === 'supported' ? (
            sortedSupportEmployees.length === 0 ? (
              <div className="p-6"><EmptyState title="No employee performance data" /></div>
            ) : (
              <div className="p-5 h-[460px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sortedSupportEmployees} margin={{ top: 10, right: 20, left: 16, bottom: 26 }} barGap={4}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E0D3" vertical={false} />
                    <XAxis
                      dataKey="employeeName"
                      tick={{ fontSize: 11, fill: '#44403C' }}
                      label={{ value: 'Employee Name', position: 'insideBottom', offset: -14, fontSize: 11, fill: '#57534E' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      ticks={[0, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500]}
                      domain={[0, 500]}
                      tick={{ fontSize: 11, fill: '#44403C' }}
                      label={{ value: 'Application Count', angle: -90, position: 'insideLeft', offset: 4, fontSize: 11, fill: '#57534E' }}
                    />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFDF9', borderColor: '#E7E0D3', borderRadius: '10px', fontSize: '12px' }}
                    />
                    <Legend verticalAlign="top" height={32} />
                    <Bar dataKey="totalHandled" name="Handled" fill="#4F46E5" maxBarSize={26} radius={[5, 5, 0, 0]}>
                      <LabelList dataKey="totalHandled" position="top" fontSize={10} fill="#4F46E5" formatter={(v) => (v > 0 ? v : '')} />
                    </Bar>
                    <Bar dataKey="resolvedTickets" name="Resolved" fill="#0D9488" maxBarSize={26} radius={[5, 5, 0, 0]}>
                      <LabelList dataKey="resolvedTickets" position="top" fontSize={10} fill="#0D9488" formatter={(v) => (v > 0 ? v : '')} />
                    </Bar>
                    <Bar dataKey="pendingTickets" name="Pending" fill="#D97706" maxBarSize={26} radius={[5, 5, 0, 0]}>
                      <LabelList dataKey="pendingTickets" position="top" fontSize={10} fill="#D97706" formatter={(v) => (v > 0 ? v : '')} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )
          ) : empAnalytics.assignedPerformance.length === 0 ? (
            <div className="p-6"><EmptyState title="No assigned owner data" /></div>
          ) : (
            <div className="p-5 h-[360px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={empAnalytics.assignedPerformance} margin={{ top: 10, right: 20, left: 16, bottom: 26 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="employeeName"
                    tick={{ fontSize: 11 }}
                    label={{ value: 'Assigned Owner', position: 'insideBottom', offset: -14, fontSize: 11, fill: '#57534E' }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11 }}
                    label={{ value: 'Application Count', angle: -90, position: 'insideLeft', offset: 4, fontSize: 11, fill: '#57534E' }}
                  />
                  <Tooltip />
                  <Legend verticalAlign="top" height={32} />
                  <Bar dataKey="totalAssigned" name="Total Assigned" fill="#141414" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="resolvedTickets" name="Resolved" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="pendingTickets" name="Pending" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )
        ) : empTab === 'supported' ? (
          sortedSupportEmployees.length === 0 ? (
            <div className="p-6"><EmptyState title="No employee performance data" /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Employee Name</th>
                    <th className="px-4 py-3 font-semibold">Files Handled</th>
                    <th className="px-4 py-3 font-semibold">Resolved</th>
                    <th className="px-4 py-3 font-semibold">Pending</th>
                    <th className="px-4 py-3 font-semibold">In Progress</th>
                    <th className="px-4 py-3 font-semibold">Avg Resolution</th>
                    <th className="px-4 py-3 font-semibold">SLA %</th>
                    <th className="px-4 py-3 font-semibold">Resubmissions</th>
                    <th className="px-4 py-3 font-semibold">Workload</th>
                    <th className="px-4 py-3 font-semibold">Productivity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedSupportEmployees.map((emp) => {
                    const prod = Number(emp.productivityIndex) || 0;
                    const prodBadgeCls = prod >= 80
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : prod >= 60
                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                        : 'bg-red-100 text-red-800 border border-red-200';
                    const isExpanded = selectedEmp?.name === emp.employeeName && selectedEmp?.roleType === 'supported';

                    return (
                      <Fragment key={emp.employeeName}>
                        <tr
                          onClick={() => openEmployeeFiles(emp.employeeName, 'supported')}
                          className={`cursor-pointer transition-colors ${isExpanded ? 'bg-blue-50/60' : 'hover:bg-slate-50'}`}
                        >
                          <td className="px-4 py-3 font-semibold text-blue-700">{emp.employeeName}</td>
                          <td className="px-4 py-3 tabular-nums">{emp.totalHandled}</td>
                          <td className="px-4 py-3 tabular-nums text-emerald-700 font-semibold">{emp.resolvedTickets}</td>
                          <td className="px-4 py-3 tabular-nums text-amber-700">{emp.pendingTickets}</td>
                          <td className="px-4 py-3 tabular-nums">{emp.inProgressTickets}</td>
                          <td className="px-4 py-3 tabular-nums">{emp.avgResolutionTime}h</td>
                          <td className="px-4 py-3 tabular-nums font-semibold text-slate-700">
                            {emp.slaAchievementPct}%
                          </td>
                          <td className="px-4 py-3 tabular-nums">{emp.resubmissionCount}</td>
                          <td className="px-4 py-3 tabular-nums text-xs text-slate-600">
                            {emp.dailyWorkload}/day · {emp.monthlyWorkload}/mo
                          </td>
                          <td className="px-4 py-3 tabular-nums font-bold">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${prodBadgeCls}`}>
                              {prod}%
                            </span>
                          </td>
                        </tr>
                        {isExpanded && renderInlineFilesRow(10)}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : empAnalytics.assignedPerformance.length === 0 ? (
          <div className="p-6"><EmptyState title="No assigned owner data" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Assigned Employee</th>
                  <th className="px-4 py-3 font-semibold">Total Assigned</th>
                  <th className="px-4 py-3 font-semibold">Resolved</th>
                  <th className="px-4 py-3 font-semibold">Pending</th>
                  <th className="px-4 py-3 font-semibold">In Progress</th>
                  <th className="px-4 py-3 font-semibold">Resubmissions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {empAnalytics.assignedPerformance.map((emp) => {
                  const isExpanded = selectedEmp?.name === emp.employeeName && selectedEmp?.roleType === 'assigned';
                  return (
                    <Fragment key={emp.employeeName}>
                      <tr
                        onClick={() => openEmployeeFiles(emp.employeeName, 'assigned')}
                        className={`cursor-pointer transition-colors ${isExpanded ? 'bg-blue-50/60' : 'hover:bg-blue-50/40'}`}
                      >
                        <td className="px-4 py-3 font-semibold text-blue-700">{emp.employeeName}</td>
                        <td className="px-4 py-3 tabular-nums">{emp.totalAssigned}</td>
                        <td className="px-4 py-3 tabular-nums text-emerald-700 font-medium">{emp.resolvedTickets}</td>
                        <td className="px-4 py-3 tabular-nums text-amber-700">{emp.pendingTickets}</td>
                        <td className="px-4 py-3 tabular-nums">{emp.inProgressTickets}</td>
                        <td className="px-4 py-3 tabular-nums">{emp.resubmissionCount}</td>
                      </tr>
                      {isExpanded && renderInlineFilesRow(6)}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Day / Month Wise File Volume (Increase / Decrease) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  File Volume Trend ({trendMode === 'day' ? 'Day-wise' : 'Month-wise'})
                </h3>
                {trendDelta && (
                  <span
                    className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      trendDelta.up ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {trendDelta.up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                    {trendDelta.diff >= 0 ? `+${trendDelta.diff}` : trendDelta.diff}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">Increase / decrease in files received vs resolved</p>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setTrendMode('day')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  trendMode === 'day' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Day
              </button>
              <button
                type="button"
                onClick={() => setTrendMode('month')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  trendMode === 'month' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Month
              </button>
            </div>
          </div>
          <div className="h-[260px]">
            {loading ? (
              <div className="w-full h-full bg-slate-100 rounded-lg animate-pulse" />
            ) : trendSeries.length === 0 ? (
              <EmptyState title="No trend data" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendSeries} margin={{ top: 8, right: 16, left: 12, bottom: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey={trendMode === 'day' ? 'date' : 'month'}
                    tick={{ fontSize: 11 }}
                    label={{ value: trendMode === 'day' ? 'Date' : 'Month', position: 'insideBottom', offset: -12, fontSize: 11, fill: '#57534E' }}
                  />
                  <YAxis
                    allowDecimals={false}
                    domain={[0, 'dataMax + 1']}
                    tick={{ fontSize: 11 }}
                    label={{ value: 'No. of Applications', angle: -90, position: 'insideLeft', offset: 4, fontSize: 11, fill: '#57534E' }}
                  />
                  <Tooltip />
                  <Legend verticalAlign="top" height={30} />
                  <Line
                    type="monotone"
                    dataKey="received"
                    name="Files Received"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                    dot={{ r: 3.5 }}
                    activeDot={{ r: 5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="resolved"
                    name="Files Resolved"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={{ r: 3.5 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* 2. Kind of Tickets / Files */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Kind of Files / Tickets</h3>
              <p className="text-xs text-slate-500 mt-0.5">Breakdown by Permit Type or Support Reason</p>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setKindMode('permit')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  kindMode === 'permit' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Permit Type
              </button>
              <button
                type="button"
                onClick={() => setKindMode('reason')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  kindMode === 'reason' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Support Reason
              </button>
            </div>
          </div>
          <div className="h-[260px]">
            {loading ? (
              <div className="w-full h-full bg-slate-100 rounded-lg animate-pulse" />
            ) : kindData.length === 0 ? (
              <EmptyState title="No category data" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={kindData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={82} paddingAngle={3}>
                    {kindData.map((entry, idx) => (
                      <Cell key={entry.name} fill={KIND_COLORS[idx % KIND_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* 3. Files Per Day */}
        <ChartCard
          title="Files Per Day"
          subtitle={`Average ${filesPerDayAvg} files/day across ${dailyData.length} active days`}
          loading={loading}
          isEmpty={dailyData.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyData} margin={{ top: 8, right: 16, left: 12, bottom: 24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11 }}
                label={{ value: 'Date', position: 'insideBottom', offset: -12, fontSize: 11, fill: '#57534E' }}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11 }}
                label={{ value: 'Applications / Day', angle: -90, position: 'insideLeft', offset: 4, fontSize: 11, fill: '#57534E' }}
              />
              <Tooltip />
              <Legend verticalAlign="top" height={30} />
              <Bar dataKey="received" name="Received / Day" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="resolved" name="Resolved / Day" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 4. Employee Productivity % Chart */}
        <ChartCard
          title="Employee Productivity (%)"
          subtitle="Productivity percentage by support employee"
          loading={loading}
          isEmpty={sortedSupportEmployees.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={sortedSupportEmployees} margin={{ top: 8, right: 16, left: 12, bottom: 24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                dataKey="employeeName"
                tick={{ fontSize: 11 }}
                label={{ value: 'Employee Name', position: 'insideBottom', offset: -12, fontSize: 11, fill: '#57534E' }}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fontSize: 11 }}
                unit="%"
                label={{ value: 'Productivity (%)', angle: -90, position: 'insideLeft', offset: 4, fontSize: 11, fill: '#57534E' }}
              />
              <Tooltip formatter={(val) => [`${val}%`, 'Productivity']} />
              <Legend verticalAlign="top" height={30} />
              <Bar dataKey="productivityIndex" name="Productivity %" fill="#10b981" radius={[4, 4, 0, 0]}>
                {sortedSupportEmployees.map((entry) => {
                  const p = Number(entry.productivityIndex) || 0;
                  return (
                    <Cell
                      key={entry.employeeName}
                      fill={p >= 80 ? '#10b981' : p >= 60 ? '#f59e0b' : '#ef4444'}
                    />
                  );
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Recent Files */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Recent Files</h3>
          <Link to="/entry" className="text-xs font-semibold text-blue-600 hover:underline">
            Go to Entry Board
          </Link>
        </div>
        {recent.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No files recorded yet. Open <strong>Entry Board</strong> in the navbar to log your first file.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">File No.</th>
                  <th className="px-4 py-3 font-semibold">Permit Type</th>
                  <th className="px-4 py-3 font-semibold">Supported By</th>
                  <th className="px-4 py-3 font-semibold">Assigned To</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">SLA</th>
                  <th className="px-4 py-3 font-semibold text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {recent.map((rec) => (
                  <tr key={rec.recordId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-900">{rec.fileNo}</td>
                    <td className="px-4 py-3 text-slate-600">{rec.permitType}</td>
                    <td className="px-4 py-3 text-slate-600">{rec.supportedBy}</td>
                    <td className="px-4 py-3 text-slate-600">{rec.assignedTo || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={rec.fileStatus} /></td>
                    <td className="px-4 py-3">
                      <SLABadge sla={rec.sla} breached={rec.slaBreached} compliant={rec.slaCompliant} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link to={`/tickets/${encodeURIComponent(rec.recordId)}`} className="text-xs font-semibold text-blue-600 hover:underline">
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
    </div>
  );
}
