/**
 * SmartSpend — Reports & Analytics
 * Builds all report views from /api/reports/* endpoints.
 */

var CHART_PALETTE = ["#f0ad4e", "#17a2b8", "#6f42c1", "#28a745", "#1a3a5c", "#dc3545", "#fd7e14", "#20c997"];

var rptCharts = { category: null, trend: null, daily: null, incomeExpense: null };
var reportCache = null;

function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    var div = document.createElement("div");
    div.appendChild(document.createTextNode(String(str)));
    return div.innerHTML;
}

function setText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
}

function getMonthLabel(monthStr) {
    var parts = monthStr.split("-");
    var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, 1);
    return d.toLocaleDateString("en-US", { year: "numeric", month: "long" });
}

function getDaysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
}

/* ---------- Filter Controls ---------- */
function populateMonthFilter() {
    var sel = document.getElementById("filter-month");
    if (!sel) return;

    var now = new Date();
    var html = "";
    for (var i = 0; i < 12; i++) {
        var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        var value = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
        var label = d.toLocaleDateString("en-US", { year: "numeric", month: "long" });
        html += '<option value="' + value + '">' + label + "</option>";
    }
    sel.innerHTML = html;
    sel.value = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
}

async function populateCategoryFilter() {
    var sel = document.getElementById("filter-category");
    if (!sel) return;

    var res = await apiRequest("/expenses/categories/");
    var categories = res.ok ? (res.data || []) : [];

    sel.innerHTML = '<option value="all">All Categories</option>' + categories.map(function (cat) {
        return '<option value="' + cat.id + '">' + escapeHTML(cat.name) + "</option>";
    }).join("");

    // Reports endpoints aggregate across all categories; per-category filtering
    // lives on the Expenses page, so this control is informational only.
    sel.disabled = true;
    sel.title = "Reports cover all categories. Use the Expenses page to filter by category.";
}

/* ---------- Data Loading ---------- */
async function loadReport() {
    var monthStr = document.getElementById("filter-month").value;
    var parts = monthStr.split("-");
    var year = parseInt(parts[0], 10);
    var month = parseInt(parts[1], 10);
    var periodQuery = "?year=" + year + "&month=" + month;

    setLoadingState("loading");

    var results = await Promise.all([
        apiRequest("/reports/monthly/" + periodQuery),
        apiRequest("/reports/categories/" + periodQuery),
        apiRequest("/reports/daily/" + periodQuery),
        apiRequest("/reports/summary/" + periodQuery),
        apiRequest("/reports/insights/" + periodQuery),
        apiRequest("/reports/trend/?months=6"),
        apiRequest("/profile/")
    ]);

    if (!results[0].ok || !results[3].ok) {
        handleApiError(results[0].ok ? results[3] : results[0]);
        setLoadingState("error");
        return;
    }

    var monthly = results[0].data;
    var categoriesRes = results[1].ok ? results[1].data : { categories: [] };
    var dailyRes = results[2].ok ? results[2].data : { days: [] };
    var summary = results[3].data;
    var insights = results[4].ok ? (results[4].data.insights || []) : [];
    var trendData = results[5].ok ? (results[5].data.trend || []) : [];
    var profile = results[6].ok ? results[6].data : {};

    if (parseFloat(monthly.total_expenses) === 0 && parseFloat(summary.current_month.total_expenses) === 0) {
        setLoadingState("empty");
        return;
    }

    reportCache = { year: year, month: month, monthly: monthly, categories: categoriesRes.categories || [], daily: dailyRes.days || [] };

    setText("report-month-label", getMonthLabel(monthStr));
    setText("report-month-label-2", getMonthLabel(monthStr));

    renderSummaryCards(profile, monthly, summary);
    renderFinancialOverview(profile, monthly);
    renderCategoryChart(reportCache.categories);
    renderTrendChart(trendData);
    renderDailyChart(year, month, reportCache.daily);
    renderIncomeExpenseChart(profile, monthly);
    renderTopCategories(reportCache.categories);
    renderHighestCategory(reportCache.categories);
    renderAverageDaily(monthly, year, month);
    renderComparison(summary);
    renderInsights(insights);

    setLoadingState("content");
}

function setLoadingState(state) {
    var loading = document.getElementById("report-loading");
    var error = document.getElementById("report-error");
    var empty = document.getElementById("report-empty-state");
    var content = document.getElementById("report-content");

    if (loading) loading.classList.toggle("d-none", state !== "loading");
    if (error) error.classList.toggle("d-none", state !== "error");
    if (empty) empty.classList.toggle("d-none", state !== "empty");
    if (content) content.classList.toggle("d-none", state !== "content");
}

/* ---------- Summary Cards ---------- */
function renderSummaryCards(profile, monthly, summary) {
    var income = parseFloat(profile.monthly_income || 0);
    var expenses = parseFloat(monthly.total_expenses);
    var savings = income - expenses;
    var savingsRate = income > 0 ? Math.round((savings / income) * 1000) / 10 : 0;
    var budgetUsage = summary.budget_usage.usage_percentage;

    setText("rpt-income", formatINR(income));
    setText("rpt-expenses", formatINR(expenses));
    setText("rpt-savings", formatINR(savings));
    setText("rpt-savings-rate", savingsRate + "%");
    setText("rpt-budget-usage", budgetUsage === null ? "—" : budgetUsage + "%");
}

/* ---------- Financial Overview Table ---------- */
function renderFinancialOverview(profile, monthly) {
    var body = document.getElementById("financial-overview-body");
    if (!body) return;

    var income = parseFloat(profile.monthly_income || 0);
    var expenses = parseFloat(monthly.total_expenses);
    var savings = income - expenses;
    var pctOfIncome = function (v) { return income > 0 ? Math.round((v / income) * 1000) / 10 + "% of income" : "—"; };

    body.innerHTML =
        '<div class="table-responsive">' +
            "<table class=\"table align-middle mb-0\">" +
                "<thead><tr><th>Component</th><th class=\"text-end\">Amount</th><th class=\"text-end\">Share</th></tr></thead>" +
                "<tbody>" +
                    "<tr>" +
                        '<td><i class="bi bi-wallet2 text-success me-1"></i>Income</td>' +
                        '<td class="text-end fw-semibold text-success-custom">' + formatINR(income) + "</td>" +
                        '<td class="text-end text-secondary">100%</td>' +
                    "</tr>" +
                    "<tr>" +
                        '<td><i class="bi bi-receipt text-danger me-1"></i>Expenses</td>' +
                        '<td class="text-end fw-semibold text-danger-custom">' + formatINR(expenses) + "</td>" +
                        '<td class="text-end text-secondary">' + pctOfIncome(expenses) + "</td>" +
                    "</tr>" +
                    "<tr>" +
                        '<td><i class="bi bi-piggy-bank text-primary-custom me-1"></i>Savings</td>' +
                        '<td class="text-end fw-semibold ' + (savings >= 0 ? "text-success-custom" : "text-danger-custom") + '">' + formatINR(savings) + "</td>" +
                        '<td class="text-end text-secondary">' + pctOfIncome(savings) + "</td>" +
                    "</tr>" +
                "</tbody>" +
            "</table>" +
            (income <= 0
                ? '<p class="small text-secondary mb-0 mt-2"><i class="bi bi-info-circle me-1"></i>Set your monthly income on the Profile page for complete savings analysis.</p>'
                : "") +
        "</div>";
}

/* ---------- Charts ---------- */
function destroyChart(key) {
    if (rptCharts[key]) {
        rptCharts[key].destroy();
        rptCharts[key] = null;
    }
}

function renderCategoryChart(categories) {
    var canvas = document.getElementById("rptCategoryChart");
    if (!canvas || typeof Chart === "undefined") return;
    destroyChart("category");

    var labels = categories.map(function (c) { return c.category; });
    var values = categories.map(function (c) { return parseFloat(c.total); });

    rptCharts.category = new Chart(canvas.getContext("2d"), {
        type: "doughnut",
        data: {
            labels: labels,
            datasets: [{
                data: values,
                backgroundColor: labels.map(function (_, i) { return CHART_PALETTE[i % CHART_PALETTE.length]; }),
                borderWidth: 2,
                borderColor: "#ffffff",
                hoverOffset: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: "60%",
            plugins: {
                legend: { position: "bottom", labels: { padding: 14, usePointStyle: true, font: { size: 11, family: "Inter" } } },
                tooltip: {
                    callbacks: {
                        label: function (ctx) {
                            var item = categories[ctx.dataIndex];
                            return " " + ctx.label + ": " + formatINR(ctx.parsed) + " (" + (item && item.percentage !== null ? item.percentage : 0) + "%)";
                        }
                    }
                }
            }
        }
    });
}

function renderTrendChart(trend) {
    var canvas = document.getElementById("rptMonthlyTrendChart");
    if (!canvas || typeof Chart === "undefined") return;
    destroyChart("trend");

    rptCharts.trend = new Chart(canvas.getContext("2d"), {
        type: "line",
        data: {
            labels: trend.map(function (t) { return t.label; }),
            datasets: [{
                label: "Total Spending",
                data: trend.map(function (t) { return parseFloat(t.total); }),
                borderColor: "#1a3a5c",
                backgroundColor: "rgba(26, 58, 92, 0.08)",
                fill: true,
                tension: 0.35,
                pointBackgroundColor: "#1a3a5c",
                pointRadius: 4,
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { callback: function (v) { return formatINR(v); }, font: { size: 11, family: "Inter" } },
                    grid: { color: "rgba(0,0,0,0.05)" }
                },
                x: { ticks: { font: { size: 11, family: "Inter" } }, grid: { display: false } }
            }
        }
    });
}

function renderDailyChart(year, month, days) {
    var canvas = document.getElementById("rptDailyChart");
    if (!canvas || typeof Chart === "undefined") return;
    destroyChart("daily");

    var totalsByDay = {};
    days.forEach(function (d) {
        var dayNum = parseInt(d.date.split("-")[2], 10);
        totalsByDay[dayNum] = parseFloat(d.total);
    });

    var totalDays = getDaysInMonth(year, month);
    var labels = [];
    var values = [];
    for (var i = 1; i <= totalDays; i++) {
        labels.push(String(i));
        values.push(totalsByDay[i] || 0);
    }

    rptCharts.daily = new Chart(canvas.getContext("2d"), {
        type: "bar",
        data: {
            labels: labels,
            datasets: [{
                label: "Spending",
                data: values,
                backgroundColor: "rgba(240, 173, 78, 0.75)",
                borderColor: "#f0ad4e",
                borderWidth: 1,
                borderRadius: 3
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { callback: function (v) { return formatINR(v); }, font: { size: 10, family: "Inter" } },
                    grid: { color: "rgba(0,0,0,0.05)" }
                },
                x: {
                    ticks: { font: { size: 9, family: "Inter" }, maxRotation: 0, autoSkip: true, maxTicksLimit: 16 },
                    grid: { display: false }
                }
            }
        }
    });
}

function renderIncomeExpenseChart(profile, monthly) {
    var canvas = document.getElementById("rptIncomeExpenseChart");
    if (!canvas || typeof Chart === "undefined") return;
    destroyChart("incomeExpense");

    rptCharts.incomeExpense = new Chart(canvas.getContext("2d"), {
        type: "bar",
        data: {
            labels: ["Income", "Expenses"],
            datasets: [{
                data: [parseFloat(profile.monthly_income || 0), parseFloat(monthly.total_expenses)],
                backgroundColor: ["rgba(40, 167, 69, 0.75)", "rgba(220, 53, 69, 0.75)"],
                borderColor: ["#28a745", "#dc3545"],
                borderWidth: 1,
                borderRadius: 6,
                maxBarThickness: 90
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { callback: function (v) { return formatINR(v); }, font: { size: 11, family: "Inter" } },
                    grid: { color: "rgba(0,0,0,0.05)" }
                },
                x: { ticks: { font: { size: 12, family: "Inter" } }, grid: { display: false } }
            }
        }
    });
}

/* ---------- Analytics Widgets ---------- */
function renderTopCategories(categories) {
    var el = document.getElementById("top-categories-list");
    if (!el) return;

    if (!categories.length) {
        el.innerHTML = '<p class="text-secondary small mb-0">No category data for this month.</p>';
        return;
    }

    var maxTotal = parseFloat(categories[0].total) || 1;
    el.innerHTML = categories.slice(0, 5).map(function (cat, idx) {
        var total = parseFloat(cat.total);
        var width = Math.max(Math.round((total / maxTotal) * 100), 4);
        return '<div class="mb-3">' +
            '<div class="d-flex justify-content-between small mb-1">' +
                "<span>" + (idx + 1) + ". <strong>" + escapeHTML(cat.category) + "</strong></span>" +
                "<span class='fw-semibold'>" + formatINR(total) + " · " + (cat.percentage === null ? "—" : cat.percentage + "%") + "</span>" +
            "</div>" +
            '<div class="progress" style="height: 8px;">' +
                '<div class="progress-bar" style="width:' + width + "%; background-color:" + CHART_PALETTE[idx % CHART_PALETTE.length] + ';"></div>' +
            "</div>" +
            '<div class="text-secondary" style="font-size:.75rem;">' + cat.transaction_count + " transaction(s)</div>" +
        "</div>";
    }).join("");
}

function renderHighestCategory(categories) {
    var el = document.getElementById("highest-expense-card");
    if (!el) return;

    if (!categories.length) {
        el.innerHTML = '<p class="text-secondary small mb-0">No expenses recorded this month.</p>';
        return;
    }

    var top = categories[0];
    el.innerHTML =
        '<div class="text-center py-2">' +
            '<div class="stat-icon mx-auto mb-2" style="background-color:' + CHART_PALETTE[0] + '22;color:' + CHART_PALETTE[0] + ';">' +
                '<i class="bi bi-trophy-fill"></i>' +
            "</div>" +
            '<h4 class="fw-bold mb-1">' + escapeHTML(top.category) + "</h4>" +
            '<div class="stat-value text-danger-custom mb-1">' + formatINR(top.total) + "</div>" +
            '<p class="text-secondary small mb-0">' + (top.percentage === null ? "" : top.percentage + "% of your spending") +
                " across " + top.transaction_count + " transaction(s)</p>" +
        "</div>";
}

function renderAverageDaily(monthly, year, month) {
    setText("avg-daily-amount", formatINR(monthly.average_daily_spending));
    setText("report-days-count", String(getDaysInMonth(year, month)));
}

function renderComparison(summary) {
    var el = document.getElementById("comparison-body");
    if (!el) return;

    var cmp = summary.comparison;
    var prev = summary.previous_month;

    var icon, colorClass, directionText;
    if (cmp.direction === "increase") {
        icon = "bi-arrow-up-right";
        colorClass = "text-danger";
        directionText = "You spent more than last month";
    } else if (cmp.direction === "decrease") {
        icon = "bi-arrow-down-right";
        colorClass = "text-success";
        directionText = "You spent less than last month";
    } else {
        icon = "bi-dash";
        colorClass = "text-secondary";
        directionText = "Spending unchanged from last month";
    }

    el.innerHTML =
        '<div class="text-center py-2">' +
            '<div class="display-6 fw-bold ' + colorClass + '"><i class="bi ' + icon + ' me-2"></i>' +
                (cmp.change_percentage === null ? "—" : Math.abs(cmp.change_percentage) + "%") +
            "</div>" +
            '<p class="' + colorClass + ' fw-semibold mb-2">' + directionText + "</p>" +
            '<p class="text-secondary small mb-1">Change: <strong class="' + colorClass + '">' + formatINR(cmp.change_amount) + "</strong></p>" +
            '<p class="text-secondary small mb-0">Last month (' + prev.month + "/" + prev.year + "): " + formatINR(prev.total_expenses) +
                " · This month: " + formatINR(summary.current_month.total_expenses) + "</p>" +
        "</div>";
}

function renderInsights(insights) {
    var el = document.getElementById("spending-insights");
    if (!el) return;

    if (!insights.length) {
        el.innerHTML = '<p class="text-secondary small mb-0">No insights available yet.</p>';
        return;
    }

    el.innerHTML = insights.map(function (text) {
        return '<div class="d-flex align-items-start gap-2 mb-2">' +
            '<i class="bi bi-lightbulb text-warning mt-1"></i>' +
            '<span class="text-secondary">' + escapeHTML(text) + "</span>" +
        "</div>";
    }).join("");
}

/* ---------- Export & Print ---------- */
function exportCSV() {
    if (!reportCache) {
        showAlert("Load a report before exporting.", "warning");
        return;
    }

    var rows = [["Type", "Label", "Amount", "Count/Share"]];
    rows.push(["Monthly Total", reportCache.year + "-" + String(reportCache.month).padStart(2, "0"), reportCache.monthly.total_expenses, reportCache.monthly.transaction_count + " transactions"]);

    reportCache.categories.forEach(function (c) {
        rows.push(["Category", c.category, c.total, c.percentage === null ? "" : c.percentage + "%"]);
    });

    var byDay = {};
    reportCache.daily.forEach(function (d) { byDay[d.date] = d.total; });
    var totalDays = getDaysInMonth(reportCache.year, reportCache.month);
    for (var i = 1; i <= totalDays; i++) {
        var iso = reportCache.year + "-" + String(reportCache.month).padStart(2, "0") + "-" + String(i).padStart(2, "0");
        rows.push(["Day", iso, byDay[iso] || "0.00", ""]);
    }

    var csv = rows.map(function (row) {
        return row.map(function (cell) { return '"' + String(cell).replace(/"/g, '""') + '"'; }).join(",");
    }).join("\n");

    var blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "smartspend-report-" + reportCache.year + "-" + String(reportCache.month).padStart(2, "0") + ".csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);

    showAlert("Report exported as CSV.", "success");
}

/* ---------- Init ---------- */
document.addEventListener("DOMContentLoaded", async function () {
    if (!requireAuth()) return;

    populateMonthFilter();
    await populateCategoryFilter();

    var retryBtn = document.getElementById("retry-btn");
    if (retryBtn) retryBtn.addEventListener("click", loadReport);

    var applyBtn = document.getElementById("apply-filters");
    if (applyBtn) applyBtn.addEventListener("click", loadReport);

    var resetBtn = document.getElementById("reset-filters");
    if (resetBtn) {
        resetBtn.addEventListener("click", function () {
            var now = new Date();
            document.getElementById("filter-month").value =
                now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
            loadReport();
        });
    }

    var exportBtn = document.getElementById("export-csv-btn");
    if (exportBtn) exportBtn.addEventListener("click", exportCSV);

    var printBtn = document.getElementById("print-report-btn");
    if (printBtn) printBtn.addEventListener("click", function () { window.print(); });

    await loadReport();
});
