/**
 * SmartSpend — Dashboard JavaScript
 * Renders the aggregated dashboard payload from GET /api/reports/dashboard/.
 * All figures come from the backend; this file only formats and visualizes.
 */

var CHART_PALETTE = ["#f0ad4e", "#17a2b8", "#6f42c1", "#28a745", "#1a3a5c", "#dc3545", "#fd7e14", "#20c997"];

function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    var div = document.createElement("div");
    div.appendChild(document.createTextNode(String(str)));
    return div.innerHTML;
}

function getBudgetBarClass(pct) {
    if (pct >= 100) return "bg-danger";
    if (pct >= 80) return "bg-warning";
    return "bg-success";
}

function formatDateLabel(isoDate) {
    var d = new Date(isoDate + "T00:00:00");
    if (isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

/* ---------- Loading ---------- */
function showDashboardLoading() {
    var el = document.getElementById("dashboard-content");
    if (!el) return;
    el.innerHTML =
        '<div class="d-flex justify-content-center align-items-center" style="min-height: 60vh;">' +
            '<div class="text-center">' +
                '<div class="spinner-border text-primary mb-3" role="status" style="width: 3rem; height: 3rem;">' +
                    '<span class="visually-hidden">Loading...</span>' +
                "</div>" +
                '<p class="text-secondary">Loading dashboard...</p>' +
            "</div>" +
        "</div>";
}

/* ---------- Greeting ---------- */
async function updateGreeting() {
    var hour = new Date().getHours();
    var greeting = "Good evening";
    if (hour < 12) greeting = "Good morning";
    else if (hour < 17) greeting = "Good afternoon";

    var name = "";
    var res = await apiRequest("/auth/me/");
    if (res.ok && res.data) {
        name = res.data.first_name || res.data.username || "";
    }

    var els = [document.getElementById("dashboard-greeting"), document.getElementById("dashboard-greeting-mobile")];
    els.forEach(function (el) {
        if (el) el.textContent = greeting + ", " + (name || "there");
    });
}

/* ---------- Summary Cards ---------- */
function renderSummaryCards(data) {
    var el = document.getElementById("summary-cards");
    if (!el) return;

    var summary = data.summary;
    var budget = data.budget_usage;
    var pct = budget.usage_percentage === null ? 0 : budget.usage_percentage;

    el.innerHTML =
        // Total Expenses
        '<div class="col-sm-6 col-xl-3">' +
            '<div class="card stat-card">' +
                '<div class="d-flex justify-content-between align-items-start">' +
                    "<div>" +
                        '<div class="stat-label">Total Expenses</div>' +
                        '<div class="stat-value text-danger-custom">' + formatINR(summary.total_expenses) + "</div>" +
                        '<div class="small text-secondary"><i class="bi bi-receipt me-1"></i>' + summary.transaction_count + ' transaction(s)</div>' +
                    "</div>" +
                    '<div class="stat-icon bg-danger bg-opacity-10 text-danger-custom">' +
                        '<i class="bi bi-receipt"></i>' +
                    "</div>" +
                "</div>" +
            "</div>" +
        "</div>" +
        // Daily Average
        '<div class="col-sm-6 col-xl-3">' +
            '<div class="card stat-card">' +
                '<div class="d-flex justify-content-between align-items-start">' +
                    "<div>" +
                        '<div class="stat-label">Daily Average</div>' +
                        '<div class="stat-value">' + formatINR(summary.average_daily_spending) + "</div>" +
                        '<div class="small text-secondary">Avg. expense ' + formatINR(summary.average_expense) + "</div>" +
                    "</div>" +
                    '<div class="stat-icon bg-primary bg-opacity-10 text-primary-custom">' +
                        '<i class="bi bi-calendar-day"></i>' +
                    "</div>" +
                "</div>" +
            "</div>" +
        "</div>" +
        // Highest Expense
        '<div class="col-sm-6 col-xl-3">' +
            '<div class="card stat-card">' +
                '<div class="d-flex justify-content-between align-items-start">' +
                    "<div>" +
                        '<div class="stat-label">Highest Expense</div>' +
                        '<div class="stat-value">' + formatINR(summary.highest_expense) + "</div>" +
                        '<div class="small text-secondary">Lowest ' + formatINR(summary.lowest_expense) + "</div>" +
                    "</div>" +
                    '<div class="stat-icon bg-success bg-opacity-10 text-success-custom">' +
                        '<i class="bi bi-graph-up-arrow"></i>' +
                    "</div>" +
                "</div>" +
            "</div>" +
        "</div>" +
        // Monthly Budget
        '<div class="col-sm-6 col-xl-3">' +
            '<div class="card stat-card">' +
                '<div class="d-flex justify-content-between align-items-start">' +
                    '<div class="w-100">' +
                        '<div class="stat-label">Monthly Budget</div>' +
                        '<div class="stat-value">' + formatINR(budget.monthly_budget) + "</div>" +
                        '<div class="d-flex align-items-center gap-2 mt-1">' +
                            '<div class="progress flex-grow-1" style="height: 6px;">' +
                                '<div class="progress-bar" id="budget-progress-card" role="progressbar" aria-valuenow="' + Math.round(pct) + '" aria-valuemin="0" aria-valuemax="100" style="width: 0%;"></div>' +
                            "</div>" +
                            '<span class="small fw-semibold">' + pct + "%</span>" +
                        "</div>" +
                        '<div class="small text-secondary mt-1">' + formatINR(budget.total_spent) + " used</div>" +
                    "</div>" +
                "</div>" +
            "</div>" +
        "</div>";

    requestAnimationFrame(function () {
        var bar = document.getElementById("budget-progress-card");
        if (bar) {
            bar.style.width = Math.min(pct, 100) + "%";
            bar.className = "progress-bar " + getBudgetBarClass(pct);
        }
    });
}

/* ---------- Budget Alert & Progress ---------- */
function renderBudgetSections(data) {
    var alertEl = document.getElementById("budget-alert");
    var budget = data.budget_usage;
    var pct = budget.usage_percentage === null ? 0 : budget.usage_percentage;

    var bar = document.getElementById("budget-progress-main");
    if (bar) {
        bar.style.width = Math.min(pct, 100) + "%";
        bar.setAttribute("aria-valuenow", Math.round(pct));
        bar.className = "progress-bar " + getBudgetBarClass(pct);
    }

    var pctLabel = document.getElementById("budget-pct-main");
    if (pctLabel) pctLabel.textContent = pct + "%";

    var used = document.getElementById("budget-used-main");
    if (used) {
        used.textContent = parseFloat(budget.over_budget) > 0
            ? formatINR(budget.over_budget) + " over budget"
            : formatINR(budget.total_spent) + " used of " + formatINR(budget.monthly_budget);
    }

    if (alertEl) {
        if (data.alerts.length > 0) {
            alertEl.innerHTML = data.alerts.map(function (a) {
                var type = a.type === "danger" ? "danger" : "warning";
                var icon = type === "danger" ? "bi-exclamation-triangle-fill" : "bi-exclamation-circle-fill";
                return '<div class="alert alert-' + type + ' d-flex align-items-start" role="alert">' +
                    '<i class="bi ' + icon + ' fs-5 me-2 mt-1"></i>' +
                    "<div><strong>Budget Alert</strong><br>" + escapeHTML(a.message) + "</div>" +
                "</div>";
            }).join("");
        } else if (parseFloat(budget.monthly_budget) > 0) {
            alertEl.innerHTML =
                '<div class="alert alert-success d-flex align-items-start" role="alert">' +
                    '<i class="bi bi-check-circle-fill fs-5 me-2 mt-1"></i>' +
                    "<div><strong>On Track</strong><br>You're within your budget. You have " + formatINR(budget.remaining) + " remaining this month.</div>" +
                "</div>";
        } else {
            alertEl.innerHTML =
                '<div class="alert alert-light border d-flex align-items-start" role="alert">' +
                    '<i class="bi bi-speedometer fs-5 me-2 mt-1 text-secondary"></i>' +
                    '<div>No monthly budget set. <a href="/budgets/">Set one now</a> to start tracking.</div>' +
                "</div>";
        }
    }
}

/* ---------- Category Doughnut Chart ---------- */
function initializeCategoryChart(categories) {
    var canvas = document.getElementById("categoryChart");
    if (!canvas || typeof Chart === "undefined") return;

    var labels = categories.map(function (c) { return c.category; });
    var values = categories.map(function (c) { return parseFloat(c.total); });

    new Chart(canvas.getContext("2d"), {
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
            cutout: "65%",
            plugins: {
                legend: {
                    position: "bottom",
                    labels: {
                        padding: 16,
                        usePointStyle: true,
                        pointStyleWidth: 10,
                        font: { size: 12, family: "Inter" }
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function (context) {
                            var total = context.dataset.data.reduce(function (a, b) { return a + b; }, 0);
                            var pct = total > 0 ? ((context.parsed / total) * 100).toFixed(1) : 0;
                            return " " + context.label + ": " + formatINR(context.parsed) + " (" + pct + "%)";
                        }
                    }
                }
            }
        }
    });
}

/* ---------- Monthly Trend Chart ---------- */
function initializeMonthlySpendingChart(trend) {
    var canvas = document.getElementById("monthlyChart");
    if (!canvas || typeof Chart === "undefined") return;

    var labels = trend.map(function (t) { return t.label; });
    var values = trend.map(function (t) { return parseFloat(t.total); });

    new Chart(canvas.getContext("2d"), {
        type: "bar",
        data: {
            labels: labels,
            datasets: [{
                label: "Monthly Expenses",
                data: values,
                backgroundColor: "rgba(26, 58, 92, 0.75)",
                borderColor: "#1a3a5c",
                borderWidth: 1,
                borderRadius: 6,
                hoverBackgroundColor: "rgba(42, 90, 140, 0.9)"
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function (context) {
                            return " " + formatINR(context.parsed.y);
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        callback: function (value) { return formatINR(value); },
                        font: { size: 11, family: "Inter" }
                    },
                    grid: { color: "rgba(0,0,0,0.05)" }
                },
                x: {
                    ticks: { font: { size: 11, family: "Inter" } },
                    grid: { display: false }
                }
            }
        }
    });
}

/* ---------- Recent Transactions ---------- */
function renderRecentTransactions(transactions) {
    var bodyEl = document.getElementById("transactions-body");
    var emptyEl = document.getElementById("empty-state");
    if (!bodyEl) return;

    if (transactions.length === 0) {
        bodyEl.innerHTML = "";
        if (emptyEl) emptyEl.classList.remove("d-none");
        return;
    }
    if (emptyEl) emptyEl.classList.add("d-none");

    var html = "";
    transactions.forEach(function (tx) {
        html +=
            "<tr>" +
                '<td class="text-secondary">' + formatDateLabel(tx.expense_date) + "</td>" +
                '<td class="fw-semibold">' + escapeHTML(tx.description) + "</td>" +
                '<td><span class="badge bg-secondary">' + escapeHTML(tx.category) + "</span></td>" +
                "<td>" + paymentMethodLabel(tx.payment_method) + "</td>" +
                '<td class="text-end fw-semibold text-danger-custom">- ' + formatINR(tx.amount) + "</td>" +
                '<td><span class="badge bg-success">Recorded</span></td>' +
            "</tr>";
    });

    bodyEl.innerHTML = html;
}

/* ---------- Spending Insight ---------- */
function renderSpendingInsight(insightText) {
    var amountEl = document.getElementById("insight-amount");
    if (!amountEl) return;

    var paragraph = amountEl.closest("p");
    if (paragraph && insightText) {
        paragraph.textContent = insightText;
    } else if (paragraph) {
        paragraph.textContent = "Add expenses to unlock personalized spending insights.";
    }
}

/* ---------- Init ---------- */
document.addEventListener("DOMContentLoaded", async function () {
    if (!requireAuth()) return;
    showDashboardLoading();

    updateGreeting();

    var res = await apiRequest("/reports/dashboard/");
    var container = document.getElementById("dashboard-content");
    if (container) container.innerHTML = "";

    if (!res.ok) {
        handleApiError(res);
        return;
    }

    var data = res.data;
    renderSummaryCards(data);
    renderBudgetSections(data);
    initializeCategoryChart(data.categories || []);
    initializeMonthlySpendingChart(data.trend || []);
    renderRecentTransactions(data.recent_transactions || []);
    renderSpendingInsight(data.insight);
});
