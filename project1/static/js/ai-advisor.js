/**
 * SmartSpend — AI Advisor page
 * Full analysis via POST /api/ai/advice/, chat replies via rule-based
 * /api/ai/quick-advice/ and /api/ai/category-advice/.
 */

var SCORE_MAP = {
    on_track: { score: 85, label: "Good", badge: "bg-success", color: "#28a745", icon: "bi-check-circle-fill" },
    warning:  { score: 60, label: "Watch Out", badge: "bg-warning text-dark", color: "#f0ad4e", icon: "bi-exclamation-circle-fill" },
    danger:   { score: 30, label: "At Risk", badge: "bg-danger", color: "#dc3545", icon: "bi-exclamation-triangle-fill" },
    info:     { score: 50, label: "Getting Started", badge: "bg-secondary", color: "#6c757d", icon: "bi-info-circle-fill" }
};

var PRIORITY_UI = {
    high:   { badge: "bg-danger", label: "High Priority", icon: "bi-arrow-up-circle-fill" },
    medium: { badge: "bg-warning text-dark", label: "Medium Priority", icon: "bi-dash-circle-fill" },
    low:    { badge: "bg-secondary", label: "Low Priority", icon: "bi-arrow-down-circle-fill" }
};

var SEVERITY_UI = {
    danger:  { border: "border-danger", icon: "bi-exclamation-triangle-fill text-danger" },
    warning: { border: "border-warning", icon: "bi-exclamation-circle-fill text-warning" },
    info:    { border: "border-primary", icon: "bi-info-circle-fill text-primary-custom" }
};

var advisorState = { categories: [], quickAdvice: null };

function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    var div = document.createElement("div");
    div.appendChild(document.createTextNode(String(str)));
    return div.innerHTML;
}

/* ---------- Main Analysis ---------- */
async function loadAdvisor() {
    var now = new Date();
    var loadingEl = document.getElementById("advisor-loading");
    var contentEl = document.getElementById("advisor-content");

    if (loadingEl) loadingEl.classList.remove("d-none");
    if (contentEl) contentEl.classList.add("d-none");

    var res = await apiRequest("/ai/advice/", {
        method: "POST",
        body: { year: now.getFullYear(), month: now.getMonth() + 1 }
    });

    if (!res.ok) {
        if (loadingEl) loadingEl.classList.add("d-none");
        handleApiError(res);
        return;
    }

    var payload = res.data;
    var advice = payload.advice;

    renderScore(advice);
    await renderSnapshot();
    renderKeyPatterns(advice.insights);
    renderRecommendations(advice.recommendations);
    await renderCategoryAnalysis();
    renderAnalysisCard(advice, payload.source);
    renderActionPlan(advice.budget_advice);

    if (loadingEl) loadingEl.classList.add("d-none");
    if (contentEl) contentEl.classList.remove("d-none");
}

/* ---------- Spending Score ---------- */
function renderScore(advice) {
    var ui = SCORE_MAP[advice.overall_status] || SCORE_MAP.info;
    var CIRCUMFERENCE = 339.292;
    var offset = CIRCUMFERENCE * (1 - ui.score / 100);

    var circle = document.getElementById("score-circle-progress");
    if (circle) {
        requestAnimationFrame(function () {
            circle.style.strokeDashoffset = offset;
            circle.setAttribute("stroke", ui.color);
        });
    }

    setText("advisor-score-num", ui.score + " / 100");

    var statusEl = document.getElementById("advisor-score-status");
    if (statusEl) {
        statusEl.textContent = ui.label;
        statusEl.className = "badge " + ui.badge;
    }

    var descEl = document.getElementById("advisor-score-desc");
    if (descEl) descEl.textContent = advice.summary;
}

function setText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
}

/* ---------- Snapshot (real monthly figures) ---------- */
async function renderSnapshot() {
    var now = new Date();
    var query = "?year=" + now.getFullYear() + "&month=" + (now.getMonth() + 1);

    var results = await Promise.all([
        apiRequest("/reports/monthly/" + query),
        apiRequest("/reports/summary/" + query)
    ]);

    var el = document.getElementById("spending-snapshot");
    if (!el) return;

    var monthly = results[0].ok ? results[0].data : null;
    var summary = results[1].ok ? results[1].data : null;

    if (!monthly && !summary) {
        el.innerHTML = '<p class="text-secondary small mb-0">Snapshot unavailable.</p>';
        return;
    }

    var usage = summary && summary.budget_usage ? summary.budget_usage : {};
    var tiles = [
        { label: "Total Spent", value: formatINR(monthly.total_expenses), icon: "bi-receipt", cls: "text-danger-custom" },
        { label: "Transactions", value: String(monthly.transaction_count), icon: "bi-list-ul", cls: "" },
        { label: "Avg. Expense", value: formatINR(monthly.average_expense), icon: "bi-calculator", cls: "" },
        { label: "Budget Used", value: usage.usage_percentage === null || usage.usage_percentage === undefined ? "—" : usage.usage_percentage + "%", icon: "bi-speedometer", cls: usage.over_budget > 0 ? "text-danger-custom" : "text-success-custom" }
    ];

    el.innerHTML =
        '<div class="row g-3">' +
            tiles.map(function (t) {
                return '<div class="col-6 col-md-3">' +
                    '<div class="d-flex align-items-center gap-2">' +
                        '<div class="stat-icon bg-primary bg-opacity-10 text-primary-custom" style="width:38px;height:38px;font-size:1rem;">' +
                            '<i class="bi ' + t.icon + '"></i>' +
                        "</div>" +
                        "<div>" +
                            '<div class="stat-label mb-0">' + t.label + "</div>" +
                            '<div class="fw-bold ' + t.cls + '">' + t.value + "</div>" +
                        "</div>" +
                    "</div>" +
                "</div>";
            }).join("") +
        "</div>";
}

/* ---------- Key Patterns ---------- */
function renderKeyPatterns(insights) {
    var el = document.getElementById("key-patterns");
    if (!el) return;

    if (!insights.length) {
        el.innerHTML = '<div class="col-12"><p class="text-secondary small mb-0">No spending patterns detected yet.</p></div>';
        return;
    }

    el.innerHTML = insights.slice(0, 4).map(function (item) {
        var sev = SEVERITY_UI[item.severity] || SEVERITY_UI.info;
        return '<div class="col-md-6">' +
            '<div class="card h-100 border-start border-3 ' + sev.border + '">' +
                '<div class="card-body py-3">' +
                    '<h6 class="fw-semibold mb-1"><i class="bi ' + sev.icon + ' me-1"></i>' + escapeHTML(item.title) + "</h6>" +
                    '<p class="text-secondary small mb-0">' + escapeHTML(item.message) + "</p>" +
                "</div>" +
            "</div>" +
        "</div>";
    }).join("");
}

/* ---------- Recommendations ---------- */
function renderRecommendations(recommendations) {
    var el = document.getElementById("recommendations-list");
    if (!el) return;

    if (!recommendations.length) {
        el.innerHTML = '<p class="text-secondary small mb-0">No recommendations right now.</p>';
        return;
    }

    el.innerHTML = recommendations.map(function (rec) {
        var pri = PRIORITY_UI[rec.priority] || PRIORITY_UI.medium;
        return '<div class="d-flex align-items-start gap-3 py-2 border-bottom">' +
            '<div class="stat-icon bg-primary bg-opacity-10 text-primary-custom flex-shrink-0" style="width:36px;height:36px;font-size:.95rem;">' +
                '<i class="bi bi-lightbulb"></i>' +
            "</div>" +
            "<div class='flex-grow-1'>" +
                '<div class="d-flex justify-content-between align-items-center flex-wrap gap-1">' +
                    '<span class="fw-semibold">' + escapeHTML(rec.title) + "</span>" +
                    '<span class="badge ' + pri.badge + '">' + pri.label + "</span>" +
                "</div>" +
                '<p class="text-secondary small mb-0">' + escapeHTML(rec.message) + "</p>" +
            "</div>" +
        "</div>";
    }).join("");
}

/* ---------- Category Analysis ---------- */
async function renderCategoryAnalysis() {
    var now = new Date();
    var res = await apiRequest("/reports/categories/?year=" + now.getFullYear() + "&month=" + (now.getMonth() + 1));
    var categories = res.ok ? (res.data.categories || []) : [];
    advisorState.categories = categories;

    var el = document.getElementById("category-analysis");
    if (!el) return;

    if (!categories.length) {
        el.innerHTML = '<p class="text-secondary small mb-0">Add expenses to see where your money goes.</p>';
        return;
    }

    var maxTotal = parseFloat(categories[0].total) || 1;
    var palette = ["#dc3545", "#f0ad4e", "#17a2b8", "#6f42c1", "#28a745"];

    el.innerHTML = categories.slice(0, 6).map(function (cat, idx) {
        var total = parseFloat(cat.total);
        var width = Math.max(Math.round((total / maxTotal) * 100), 4);
        return '<div class="mb-3">' +
            '<div class="d-flex justify-content-between small mb-1">' +
                "<span>" + escapeHTML(cat.category) + "</span>" +
                "<span class='fw-semibold'>" + formatINR(total) + "</span>" +
            "</div>" +
            '<div class="progress" style="height: 8px;">' +
                '<div class="progress-bar" style="width:' + width + "%; background-color:" + palette[idx % palette.length] + ';"></div>' +
            "</div>" +
        "</div>";
    }).join("");
}

/* ---------- Analysis Card ---------- */
function renderAnalysisCard(advice, source) {
    var el = document.getElementById("analysis-card");
    if (!el) return;

    var sourceBadge = source === "ai"
        ? '<span class="badge bg-primary"><i class="bi bi-stars me-1"></i>AI Generated</span>'
        : '<span class="badge bg-secondary"><i class="bi bi-cpu me-1"></i>SmartSpend Rule Engine</span>';

    el.innerHTML =
        '<div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">' +
            "<h6 class='fw-bold mb-0'>This Month's Summary</h6>" +
            sourceBadge +
        "</div>" +
        '<p class="mb-0">' + escapeHTML(advice.summary) + "</p>";
}

/* ---------- Action Plan ---------- */
function renderActionPlan(budgetAdvice) {
    var el = document.getElementById("action-plan");
    if (!el) return;

    if (!budgetAdvice.length) {
        el.innerHTML = '<p class="text-secondary small mb-0">Create budgets to receive a personalized action plan.</p>';
        return;
    }

    el.innerHTML =
        '<div class="list-group list-group-flush">' +
            budgetAdvice.map(function (item) {
                var pri = PRIORITY_UI[item.priority] || PRIORITY_UI.medium;
                return '<div class="list-group-item px-0 d-flex align-items-start gap-3">' +
                    '<i class="bi bi-check2-square text-primary-custom mt-1"></i>' +
                    "<div class='flex-grow-1'>" +
                        '<div class="d-flex justify-content-between flex-wrap gap-1">' +
                            '<span class="fw-semibold">' + escapeHTML(item.category) + "</span>" +
                            '<span class="badge ' + pri.badge + '">' + pri.label + "</span>" +
                        "</div>" +
                        '<p class="text-secondary small mb-0">' + escapeHTML(item.message) + "</p>" +
                    "</div>" +
                "</div>";
            }).join("") +
        "</div>";
}

/* ---------- Chat Advisor ---------- */
function appendChatMessage(role, contentHTML) {
    var body = document.getElementById("chat-body");
    if (!body) return null;

    var isUser = role === "user";
    var wrapper = document.createElement("div");
    wrapper.className = "chat-message mb-3 " + (isUser ? "chat-user" : "chat-advisor");
    wrapper.innerHTML =
        '<div class="d-flex ' + (isUser ? "justify-content-end" : "") + '">' +
            '<div class="chat-bubble rounded-3 p-3 ' + (isUser ? "chat-bubble-user" : "chat-bubble-advisor") + '" style="max-width:85%;">' +
                (isUser ? "" : '<div class="small text-secondary mb-1 fw-semibold"><i class="bi bi-robot me-1"></i>Advisor</div>') +
                "<div>" + contentHTML + "</div>" +
            "</div>" +
        "</div>";

    body.appendChild(wrapper);
    body.scrollTop = body.scrollHeight;
    return wrapper;
}

function getTypingIndicator() {
    return appendChatMessage("advisor", '<span class="typing-dots"><span>.</span><span>.</span><span>.</span></span>');
}

async function getQuickAdviceCached() {
    if (advisorState.quickAdvice) return advisorState.quickAdvice;
    var now = new Date();
    var res = await apiRequest("/ai/quick-advice/?year=" + now.getFullYear() + "&month=" + (now.getMonth() + 1));
    advisorState.quickAdvice = res.ok ? res.data.advice : null;
    return advisorState.quickAdvice;
}

async function generateChatReply(question) {
    var q = question.toLowerCase();

    // If the question mentions one of the user's real categories, answer with
    // dedicated per-category rule-based advice.
    var matched = advisorState.categories.find(function (c) {
        return c.category.length >= 4 && q.indexOf(c.category.toLowerCase()) !== -1;
    });

    if (matched) {
        var now = new Date();
        var catRes = await apiRequest("/ai/category-advice/", {
            method: "POST",
            body: { category_id: matched.category_id, year: now.getFullYear(), month: now.getMonth() + 1 }
        });
        if (catRes.ok) {
            var data = catRes.data;
            var lines = ["Here's your <strong>" + escapeHTML(data.category.name) + "</strong> breakdown for this month:"];
            lines.push("<ul class='mb-0 ps-3'>" +
                "<li>Spent: <strong>" + formatINR(data.stats.spent) + "</strong> across " + data.stats.transaction_count + " transaction(s)</li>");
            if (data.stats.budget) {
                lines.push("<li>Budget usage: <strong>" + (data.stats.usage_percentage === null ? "—" : data.stats.usage_percentage + "%") + "</strong> of " + formatINR(data.stats.budget) + "</li>");
            } else {
                lines.push("<li>No budget set for this category yet.</li>");
            }
            if (data.stats.month_over_month_change !== null && data.stats.month_over_month_change !== undefined) {
                var chg = data.stats.month_over_month_change;
                lines.push("<li>" + (chg >= 0 ? "Up " : "Down ") + Math.abs(chg) + "% vs last month</li>");
            }
            lines.push("</ul>");
            if (Array.isArray(data.advice) && data.advice.length) {
                lines.push(data.advice[0].message);
            }
            return lines.join("");
        }
    }

    // Fallback: general rule-based advice summary + top tips.
    var advice = await getQuickAdviceCached();
    if (!advice) {
        return "I'm having trouble reaching the analysis service right now. Please try again shortly.";
    }

    var parts = [escapeHTML(advice.summary)];
    if (advice.recommendations && advice.recommendations.length) {
        parts.push("<ul class='mb-0 ps-3'>" + advice.recommendations.slice(0, 2).map(function (rec) {
            return "<li><strong>" + escapeHTML(rec.title) + ":</strong> " + escapeHTML(rec.message) + "</li>";
        }).join("") + "</ul>");
    }
    return parts.join("");
}

function initChat() {
    var form = document.getElementById("chat-form");
    var input = document.getElementById("chat-input");
    if (!form || !input) return;

    async function sendQuestion(question) {
        if (!question.trim()) return;
        input.value = "";
        appendChatMessage("user", escapeHTML(question));

        var typing = getTypingIndicator();
        try {
            var reply = await generateChatReply(question);
            if (typing) typing.remove();
            appendChatMessage("advisor", reply);
        } catch (err) {
            if (typing) typing.remove();
            appendChatMessage("advisor", "Sorry — something went wrong while analyzing that. Please try again.");
        }
    }

    form.addEventListener("submit", function (e) {
        e.preventDefault();
        sendQuestion(input.value);
    });

    document.querySelectorAll(".suggested-question").forEach(function (btn) {
        btn.addEventListener("click", function () {
            sendQuestion(btn.getAttribute("data-question"));
        });
    });
}

/* ---------- Init ---------- */
document.addEventListener("DOMContentLoaded", async function () {
    if (!requireAuth()) return;
    initChat();
    await loadAdvisor();
});
