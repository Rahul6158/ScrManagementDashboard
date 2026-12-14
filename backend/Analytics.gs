/**
 * Analytics.gs
 * Server-side KPI, Chart, Employee Performance, SLA Report, and Export calculations.
 * Applies date filters consistently and never exposes unauthorized records.
 */

function computeKPIsFromRecords_(records) {
  var distinctIds = {};
  var resolvedCount = 0;
  var pendingCount = 0;
  var inProgressCount = 0;
  var onHoldCount = 0;
  var totalResubmissions = 0;
  var recordsWithResubmission = 0;

  var resolvedHoursSum = 0;
  var resolvedWithHoursCount = 0;
  var slaEligibleResolved = 0;
  var slaCompliantCount = 0;
  var slaBreachedCount = 0;
  var todayStr = formatDateOnly(new Date(), CONFIG.DEFAULT_TIMEZONE);
  var todayTickets = 0;

  for (var i = 0; i < records.length; i++) {
    var r = records[i];
    if (r.recordId) distinctIds[r.recordId] = true;
    if (r.startDate === todayStr) todayTickets++;

    var status = String(r.fileStatus || '').trim().toLowerCase();
    if (status === 'resolved') {
      resolvedCount++;
      if (r.computedHours !== null && r.computedHours !== undefined && !isNaN(r.computedHours)) {
        resolvedHoursSum += Number(r.computedHours);
        resolvedWithHoursCount++;
      }
      if (r.slaCompliant !== null && r.slaCompliant !== undefined) {
        slaEligibleResolved++;
        if (r.slaCompliant) {
          slaCompliantCount++;
        } else {
          slaBreachedCount++;
        }
      }
    } else if (status === 'in progress') {
      inProgressCount++;
    } else if (status === 'on hold') {
      onHoldCount++;
    } else {
      pendingCount++;
    }

    var resub = Number(r.resubmissionCount) || 0;
    totalResubmissions += resub;
    if (resub > 0) recordsWithResubmission++;
  }

  var totalTickets = Object.keys(distinctIds).length || records.length;
  var avgResolutionTime = resolvedWithHoursCount > 0
    ? Math.round((resolvedHoursSum / resolvedWithHoursCount) * 100) / 100
    : 0;
  var slaAchievementPct = slaEligibleResolved > 0
    ? Math.round((slaCompliantCount / slaEligibleResolved) * 1000) / 10
    : 0;
  var resolutionRate = totalTickets > 0
    ? Math.round((resolvedCount / totalTickets) * 1000) / 10
    : 0;
  var resubmissionRate = totalTickets > 0
    ? Math.round((recordsWithResubmission / totalTickets) * 1000) / 10
    : 0;

  return {
    totalTickets: totalTickets,
    todayTickets: todayTickets,
    resolvedTickets: resolvedCount,
    pendingTickets: pendingCount,
    inProgressTickets: inProgressCount,
    onHoldTickets: onHoldCount,
    avgResolutionTime: avgResolutionTime,
    slaAchievementPct: slaAchievementPct,
    slaBreachedTickets: slaBreachedCount,
    totalResubmissions: totalResubmissions,
    resolutionRate: resolutionRate,
    resubmissionRate: resubmissionRate
  };
}

function invalidateDashboardCache_() {
  try {
    CacheService.getScriptCache().removeAll([
      'DASH_BUNDLE_ALL',
      'DASH_BUNDLE_OWNER',
      'DASH_BUNDLE_ADMIN'
    ]);
  } catch (e) {}
}

function handleGetDashboardBundle(user, payload) {
  requireAction(user, 'VIEW_OVERALL_DASHBOARD');
  var f = payload || {};
  var isUnfiltered = !f.startDate && !f.endDate && !f.supportReason && !f.application && !f.permitType && !f.fileStatus && !f.supportedBy && !f.query;
  var cacheKey = 'DASH_BUNDLE_ALL';
  var cache = CacheService.getScriptCache();

  if (isUnfiltered) {
    var cached = cache.get(cacheKey);
    if (cached) {
      try {
        var parsed = JSON.parse(cached);
        parsed.role = user.role;
        return parsed;
      } catch (e) {}
    }
  }

  var db = readAllRecords_();
  var accessible = db.records.filter(function (r) { return canAccessRecord(user, r); });
  var filtered = filterRecords_(accessible, f);

  var kpis = computeKPIsFromRecords_(filtered);
  var recent = filtered
    .slice()
    .sort(function (a, b) {
      return String(b.updatedAt || b.startDate).localeCompare(String(a.updatedAt || a.startDate));
    })
    .slice(0, 10);

  var summary = {
    role: user.role,
    kpis: kpis,
    recentSubmissions: recent
  };

  var charts = buildChartsFromFiltered_(filtered);
  var employeeAnalytics = hasAction(user, 'VIEW_TEAM_PERFORMANCE')
    ? buildEmployeeAnalyticsFromFiltered_(filtered)
    : { supportPerformance: [], assignedPerformance: [] };

  var bundle = {
    summary: summary,
    charts: charts,
    employeeAnalytics: employeeAnalytics
  };

  if (isUnfiltered) {
    try {
      cache.put(cacheKey, JSON.stringify(bundle), CONFIG.CACHE_TTL_SECONDS);
    } catch (e) {}
  }

  return bundle;
}

function handleGetDashboardSummary(user, payload) {
  requireAction(user, 'VIEW_OVERALL_DASHBOARD');
  var db = readAllRecords_();
  var accessible = db.records.filter(function (r) { return canAccessRecord(user, r); });
  var filtered = filterRecords_(accessible, payload || {});
  var kpis = computeKPIsFromRecords_(filtered);

  var recent = filtered
    .slice()
    .sort(function (a, b) {
      return String(b.updatedAt || b.startDate).localeCompare(String(a.updatedAt || a.startDate));
    })
    .slice(0, 10);

  return {
    role: user.role,
    kpis: kpis,
    recentSubmissions: recent
  };
}

function handleGetChartData(user, payload) {
  requireAction(user, 'VIEW_OVERALL_DASHBOARD');
  var db = readAllRecords_();
  var accessible = db.records.filter(function (r) { return canAccessRecord(user, r); });
  var filtered = filterRecords_(accessible, payload || {});
  return buildChartsFromFiltered_(filtered);
}

function buildChartsFromFiltered_(filtered) {

  // 1. Ticket Status Distribution
  var statusMap = { Resolved: 0, Pending: 0, 'In Progress': 0, 'On Hold': 0 };
  // 2. Daily Ticket Volume & 5. Avg Resolution Time daily
  var dailyMap = {};
  // 3. Monthly Ticket Trends & 6. SLA Achievement Trends
  var monthlyMap = {};
  // 4. Employee Performance (Supported By)
  var supportEmpMap = {};
  // 7. Permit Type Distribution & Permit x Reason Breakdown
  var permitMap = {};
  var permitReasonMap = {};
  // 8. Scrutiny Support Reason Distribution, Time Taken & Monthly Breakdown
  var reasonMap = {};
  var reasonTimeMap = {};
  var issueMonthlyMap = {};
  var issueMonthlyByYearMap = {};
  var yearsSet = {};
  var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // 9. File Resubmission Analytics
  var resubBuckets = { '0 Resubmissions': 0, '1 Resubmission': 0, '2+ Resubmissions': 0 };
  // 10. Assigned Employee Workload (Assigned To)
  var assignedEmpMap = {};

  for (var i = 0; i < filtered.length; i++) {
    var r = filtered[i];
    var statusRaw = String(r.fileStatus || 'Pending').trim();
    var statusNorm = statusRaw.toLowerCase();
    if (statusNorm === 'resolved') statusMap.Resolved++;
    else if (statusNorm === 'in progress') statusMap['In Progress']++;
    else if (statusNorm === 'on hold') statusMap['On Hold']++;
    else statusMap.Pending++;

    // Daily Volume (by startDate for received, endDate for resolved)
    if (r.startDate) {
      if (!dailyMap[r.startDate]) {
        dailyMap[r.startDate] = { date: r.startDate, received: 0, resolved: 0, hoursSum: 0, hoursCount: 0 };
      }
      dailyMap[r.startDate].received++;

      var monthKey = r.startDate.slice(0, 7);
      if (!monthlyMap[monthKey]) {
        monthlyMap[monthKey] = { month: monthKey, received: 0, resolved: 0, slaCompliant: 0, slaTotal: 0 };
      }
      monthlyMap[monthKey].received++;
    }

    if (statusNorm === 'resolved') {
      var resDate = r.endDate || r.startDate;
      if (resDate) {
        if (!dailyMap[resDate]) {
          dailyMap[resDate] = { date: resDate, received: 0, resolved: 0, hoursSum: 0, hoursCount: 0 };
        }
        dailyMap[resDate].resolved++;
        if (r.computedHours !== null && r.computedHours !== undefined) {
          dailyMap[resDate].hoursSum += Number(r.computedHours);
          dailyMap[resDate].hoursCount++;
        }

        var resMonth = resDate.slice(0, 7);
        if (!monthlyMap[resMonth]) {
          monthlyMap[resMonth] = { month: resMonth, received: 0, resolved: 0, slaCompliant: 0, slaTotal: 0 };
        }
        monthlyMap[resMonth].resolved++;
        if (r.slaCompliant !== null && r.slaCompliant !== undefined) {
          monthlyMap[resMonth].slaTotal++;
          if (r.slaCompliant) monthlyMap[resMonth].slaCompliant++;
        }
      }
    }

    // Supported By performance
    var sup = r.supportedBy || 'Unassigned';
    if (!supportEmpMap[sup]) {
      supportEmpMap[sup] = { name: sup, handled: 0, resolved: 0, pending: 0, inProgress: 0, hoursSum: 0, hoursCount: 0 };
    }
    supportEmpMap[sup].handled++;
    if (statusNorm === 'resolved') {
      supportEmpMap[sup].resolved++;
      if (r.computedHours !== null && r.computedHours !== undefined) {
        supportEmpMap[sup].hoursSum += Number(r.computedHours);
        supportEmpMap[sup].hoursCount++;
      }
    } else if (statusNorm === 'in progress') {
      supportEmpMap[sup].inProgress++;
    } else {
      supportEmpMap[sup].pending++;
    }

    // Assigned To workload (strictly separate from Supported By)
    var asg = r.assignedTo || 'Unassigned';
    if (!assignedEmpMap[asg]) {
      assignedEmpMap[asg] = { name: asg, total: 0, pending: 0, resolved: 0 };
    }
    assignedEmpMap[asg].total++;
    if (statusNorm === 'resolved') assignedEmpMap[asg].resolved++;
    else assignedEmpMap[asg].pending++;

    // Permit Type (normalized so Layout & LP are unified)
    var pt = normalizePermitType(r.permitType) || 'Unspecified';
    permitMap[pt] = (permitMap[pt] || 0) + 1;

    // Support Reason
    var sr = r.supportReason || 'Unspecified';
    reasonMap[sr] = (reasonMap[sr] || 0) + 1;

    if (!permitReasonMap[pt]) permitReasonMap[pt] = {};
    permitReasonMap[pt][sr] = (permitReasonMap[pt][sr] || 0) + 1;

    if (!reasonTimeMap[sr]) {
      reasonTimeMap[sr] = { name: sr, count: 0, totalHours: 0, timedCount: 0 };
    }
    reasonTimeMap[sr].count++;
    if (r.computedHours !== null && r.computedHours !== undefined && !isNaN(r.computedHours)) {
      reasonTimeMap[sr].totalHours += Number(r.computedHours);
      reasonTimeMap[sr].timedCount++;
    }
    if (!issueMonthlyMap[sr]) {
      issueMonthlyMap[sr] = MONTH_NAMES.map(function (m) { return { month: m, count: 0 }; });
    }
    if (!issueMonthlyByYearMap[sr]) {
      issueMonthlyByYearMap[sr] = {};
    }
    if (r.startDate && r.startDate.length >= 7) {
      var yr = r.startDate.slice(0, 4);
      yearsSet[yr] = true;
      if (!issueMonthlyByYearMap[sr][yr]) {
        issueMonthlyByYearMap[sr][yr] = MONTH_NAMES.map(function (m) { return { month: m, count: 0 }; });
      }
      var mIdx = Number(r.startDate.slice(5, 7)) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        issueMonthlyMap[sr][mIdx].count++;
        issueMonthlyByYearMap[sr][yr][mIdx].count++;
      }
    }

    // Resubmission buckets
    var resub = Number(r.resubmissionCount) || 0;
    if (resub === 0) resubBuckets['0 Resubmissions']++;
    else if (resub === 1) resubBuckets['1 Resubmission']++;
    else resubBuckets['2+ Resubmissions']++;
  }

  var dailyVolume = Object.keys(dailyMap).sort().map(function (k) {
    var d = dailyMap[k];
    return {
      date: d.date,
      received: d.received,
      resolved: d.resolved,
      avgResolutionHours: d.hoursCount > 0 ? Math.round((d.hoursSum / d.hoursCount) * 100) / 100 : 0
    };
  });

  var monthlyTrends = Object.keys(monthlyMap).sort().map(function (k) {
    var m = monthlyMap[k];
    return {
      month: m.month,
      received: m.received,
      resolved: m.resolved,
      slaAchievementPct: m.slaTotal > 0 ? Math.round((m.slaCompliant / m.slaTotal) * 1000) / 10 : 0
    };
  });

  var employeePerformance = Object.keys(supportEmpMap).map(function (k) {
    var e = supportEmpMap[k];
    return {
      name: e.name,
      handled: e.handled,
      resolved: e.resolved,
      pending: e.pending,
      inProgress: e.inProgress,
      avgResolutionHours: e.hoursCount > 0 ? Math.round((e.hoursSum / e.hoursCount) * 100) / 100 : 0
    };
  });

  var assignedWorkload = Object.keys(assignedEmpMap).map(function (k) {
    return assignedEmpMap[k];
  });

  var timeByReason = Object.keys(reasonTimeMap).map(function (k) {
    var item = reasonTimeMap[k];
    var totalH = Math.round(item.totalHours * 100) / 100;
    return {
      name: item.name,
      count: item.count,
      totalHours: totalH,
      avgHours: item.timedCount > 0 ? Math.round((item.totalHours / item.timedCount) * 100) / 100 : 0
    };
  }).sort(function (a, b) { return b.totalHours - a.totalHours; });

  var permitReasonBreakdown = Object.keys(permitReasonMap).map(function (ptKey) {
    var reasonsObj = permitReasonMap[ptKey];
    var reasons = Object.keys(reasonsObj).map(function (rk) {
      return { name: rk, count: reasonsObj[rk] };
    }).sort(function (a, b) { return b.count - a.count; });
    return {
      permitType: ptKey,
      total: permitMap[ptKey] || 0,
      topReason: reasons.length > 0 ? reasons[0].name : '',
      reasons: reasons
    };
  }).sort(function (a, b) { return b.total - a.total; });

  return {
    statusDistribution: Object.keys(statusMap).map(function (k) { return { name: k, value: statusMap[k] }; }),
    dailyVolume: dailyVolume,
    monthlyTrends: monthlyTrends,
    employeePerformance: employeePerformance,
    permitTypeDistribution: Object.keys(permitMap)
      .map(function (k) { return { name: k, value: permitMap[k] }; })
      .sort(function (a, b) { return b.value - a.value; }),
    supportReasonDistribution: Object.keys(reasonMap)
      .map(function (k) { return { name: k, value: reasonMap[k] }; })
      .sort(function (a, b) { return b.value - a.value; }),
    timeByReason: timeByReason,
    permitReasonBreakdown: permitReasonBreakdown,
    issueMonthlyBreakdown: issueMonthlyMap,
    issueMonthlyByYear: issueMonthlyByYearMap,
    availableYears: Object.keys(yearsSet).sort().reverse(),
    resubmissionAnalytics: Object.keys(resubBuckets).map(function (k) { return { name: k, value: resubBuckets[k] }; }),
    assignedWorkload: assignedWorkload
  };
}

function handleGetEmployeeAnalytics(user, payload) {
  requireAction(user, 'VIEW_TEAM_PERFORMANCE');
  var db = readAllRecords_();
  var accessible = db.records.filter(function (r) { return canAccessRecord(user, r); });
  var filtered = filterRecords_(accessible, payload || {});
  return buildEmployeeAnalyticsFromFiltered_(filtered);
}

function buildEmployeeAnalyticsFromFiltered_(filtered) {

  var supportStats = {};
  var assignedStats = {};

  for (var i = 0; i < filtered.length; i++) {
    var r = filtered[i];
    var status = String(r.fileStatus || '').trim().toLowerCase();

    // 1. Supported By metrics
    var sup = r.supportedBy || 'Unassigned';
    if (!supportStats[sup]) {
      supportStats[sup] = {
        employeeName: sup,
        totalHandled: 0,
        resolvedTickets: 0,
        pendingTickets: 0,
        inProgressTickets: 0,
        hoursSum: 0,
        hoursCount: 0,
        slaCompliant: 0,
        slaEligible: 0,
        resubmissionCount: 0,
        activeDays: {},
        activeMonths: {},
        reasonCounts: {}
      };
    }
    var s = supportStats[sup];
    s.totalHandled++;
    var srKey = r.supportReason || 'Unspecified';
    s.reasonCounts[srKey] = (s.reasonCounts[srKey] || 0) + 1;
    s.resubmissionCount += (Number(r.resubmissionCount) || 0);
    if (r.startDate) {
      s.activeDays[r.startDate] = true;
      s.activeMonths[r.startDate.slice(0, 7)] = true;
    }

    if (status === 'resolved') {
      s.resolvedTickets++;
      if (r.computedHours !== null && r.computedHours !== undefined) {
        s.hoursSum += Number(r.computedHours);
        s.hoursCount++;
      }
      if (r.slaCompliant !== null && r.slaCompliant !== undefined) {
        s.slaEligible++;
        if (r.slaCompliant) s.slaCompliant++;
      }
    } else if (status === 'in progress') {
      s.inProgressTickets++;
    } else {
      s.pendingTickets++;
    }

    // 2. Assigned To metrics (strictly separate)
    var asg = r.assignedTo || 'Unassigned';
    if (!assignedStats[asg]) {
      assignedStats[asg] = {
        employeeName: asg,
        totalAssigned: 0,
        resolvedTickets: 0,
        pendingTickets: 0,
        inProgressTickets: 0,
        resubmissionCount: 0
      };
    }
    var a = assignedStats[asg];
    a.totalAssigned++;
    a.resubmissionCount += (Number(r.resubmissionCount) || 0);
    if (status === 'resolved') a.resolvedTickets++;
    else if (status === 'in progress') a.inProgressTickets++;
    else a.pendingTickets++;
  }

  var supportList = Object.keys(supportStats).map(function (k) {
    var s = supportStats[k];
    var dayCount = Object.keys(s.activeDays).length || 1;
    var monthCount = Object.keys(s.activeMonths).length || 1;
    var avgHours = s.hoursCount > 0 ? Math.round((s.hoursSum / s.hoursCount) * 100) / 100 : 0;
    var slaPct = s.slaEligible > 0 ? Math.round((s.slaCompliant / s.slaEligible) * 1000) / 10 : 0;
    var resolutionRate = s.totalHandled > 0 ? (s.resolvedTickets / s.totalHandled) * 100 : 0;
    // Balanced productivity index: SLA (50%) + Resolution Rate (50%)
    var productivityIndex = Math.round(((slaPct * 0.5) + (resolutionRate * 0.5)) * 10) / 10;

    return {
      employeeName: s.employeeName,
      totalHandled: s.totalHandled,
      resolvedTickets: s.resolvedTickets,
      pendingTickets: s.pendingTickets,
      inProgressTickets: s.inProgressTickets,
      avgResolutionTime: avgHours,
      slaAchievementPct: slaPct,
      resubmissionCount: s.resubmissionCount,
      dailyWorkload: Math.round((s.totalHandled / dayCount) * 10) / 10,
      monthlyWorkload: Math.round((s.totalHandled / monthCount) * 10) / 10,
      productivityIndex: productivityIndex,
      topReasons: Object.keys(s.reasonCounts)
        .map(function (rk) { return { name: rk, count: s.reasonCounts[rk] }; })
        .sort(function (a, b) { return b.count - a.count; })
    };
  }).sort(function (a, b) {
    if (b.resolvedTickets !== a.resolvedTickets) return b.resolvedTickets - a.resolvedTickets;
    return b.productivityIndex - a.productivityIndex;
  });

  var assignedList = Object.keys(assignedStats).map(function (k) {
    return assignedStats[k];
  });

  return {
    supportPerformance: supportList,
    assignedPerformance: assignedList
  };
}

function handleGetSLAReport(user, payload) {
  var db = readAllRecords_();
  var accessible = db.records.filter(function (r) { return canAccessRecord(user, r); });
  var filtered = filterRecords_(accessible, payload || {});
  var bands = getSLAConfig();

  var bandCounts = {};
  for (var b = 0; b < bands.length; b++) {
    bandCounts[bands[b].label] = {
      label: bands[b].label,
      compliant: bands[b].compliant,
      count: 0
    };
  }

  var breachedTickets = [];
  var pendingAgingTickets = [];
  var eligibleResolved = 0;
  var compliantCount = 0;

  for (var i = 0; i < filtered.length; i++) {
    var r = filtered[i];
    var status = String(r.fileStatus || '').trim().toLowerCase();
    if (status === 'resolved') {
      if (r.slaCompliant !== null && r.slaCompliant !== undefined) {
        eligibleResolved++;
        if (r.slaCompliant) compliantCount++;
        else breachedTickets.push(r);
      }
      if (bandCounts[r.sla]) {
        bandCounts[r.sla].count++;
      }
    } else {
      pendingAgingTickets.push({
        recordId: r.recordId,
        ticketNo: r.ticketNo,
        fileNo: r.fileNo,
        fileStatus: r.fileStatus,
        supportedBy: r.supportedBy,
        assignedTo: r.assignedTo,
        startDate: r.startDate,
        startTime: r.startTime,
        pendingAgingHours: r.pendingAgingHours
      });
    }
  }

  pendingAgingTickets.sort(function (a, b) {
    return (b.pendingAgingHours || 0) - (a.pendingAgingHours || 0);
  });

  return {
    slaAchievementPct: eligibleResolved > 0 ? Math.round((compliantCount / eligibleResolved) * 1000) / 10 : 0,
    eligibleResolved: eligibleResolved,
    compliantCount: compliantCount,
    breachedCount: breachedTickets.length,
    bandBreakdown: Object.keys(bandCounts).map(function (k) { return bandCounts[k]; }),
    breachedTickets: breachedTickets,
    pendingAgingTickets: pendingAgingTickets
  };
}

function handleGetEngineerDashboard(user) {
  requireAction(user, 'VIEW_ENGINEER_DASHBOARD');
  var db = readAllRecords_();
  var records = db.records;
  var todayStr = formatDateOnly(new Date(), CONFIG.DEFAULT_TIMEZONE);

  var myTickets = records.filter(function (r) {
    return isOwnRecord(user, r);
  });

  var resolvedCount = 0;
  var pendingCount = 0;
  var todayCount = 0;
  var summaryMap = {};

  for (var i = 0; i < records.length; i++) {
    var r = records[i];
    if (r.startDate === todayStr) todayCount++;
    var statusNorm = String(r.fileStatus || '').trim().toLowerCase();
    if (statusNorm === 'resolved') resolvedCount++;
    else pendingCount++;

    // Pre-aggregated colleague workload summary (no raw Remarks or bulk Source Data)
    var empName = String(r.supportedBy || 'Unassigned').trim();
    if (!summaryMap[empName]) {
      summaryMap[empName] = {
        employeeName: empName,
        totalHandled: 0,
        resolved: 0,
        pending: 0,
        inProgress: 0
      };
    }
    summaryMap[empName].totalHandled++;
    if (statusNorm === 'resolved') summaryMap[empName].resolved++;
    else if (statusNorm === 'in progress') summaryMap[empName].inProgress++;
    else summaryMap[empName].pending++;
  }

  var colleagueSummary = Object.keys(summaryMap).map(function (k) {
    return summaryMap[k];
  }).sort(function (a, b) {
    return b.resolved - a.resolved;
  });

  return {
    myTickets: myTickets,
    teamCounts: {
      total: records.length,
      today: todayCount,
      resolved: resolvedCount,
      pending: pendingCount
    },
    colleagueSummary: colleagueSummary
  };
}

function handleExportReport(user, payload) {
  requireAction(user, 'EXPORT_DATA');
  var db = readAllRecords_();
  // Enforce authorization: never export records user cannot access
  var accessible = db.records.filter(function (r) { return canAccessRecord(user, r); });
  var filtered = filterRecords_(accessible, payload || {});

  var reportType = (payload && payload.reportType) || 'tickets';
  if (reportType === 'employee_performance') {
    requireAdmin(user);
    return handleGetEmployeeAnalytics(user, payload);
  }
  if (reportType === 'sla_report') {
    requireAdmin(user);
    return handleGetSLAReport(user, payload);
  }
  if (reportType === 'monthly_summary') {
    requireAdmin(user);
    var charts = handleGetChartData(user, payload);
    return { monthlyTrends: charts.monthlyTrends, kpis: computeKPIsFromRecords_(filtered) };
  }

  return {
    records: filtered,
    total: filtered.length,
    exportedBy: user.email,
    exportedAt: formatTimestamp(new Date())
  };
}
