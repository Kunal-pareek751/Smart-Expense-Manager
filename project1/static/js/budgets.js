/**
 * SmartSpend — Budget Management
 * CRUD, filtering, alerts, and insights for budgets,
 * backed by the Django REST API (/api/budgets/).
 */

/* ---------- Status UI Config (backend status values) ---------- */
var STATUS_UI = {
    exceeded:         { label: "Exceeded",          color: "danger",  icon: "bi-exclamation-triangle-fill", message: "Budget exceeded." },
    almost_reached:   { label: "Almost Reached",    color: "warning", icon: "bi-exclamation-circle-fill",   message: "Be careful with additional spending." },
    approaching_limit:{ label: "Approaching Limit", color: "info",    icon: "bi-info-circle-fill",          message: "Getting close to your budget." },
    on_track:         { label: "On Track",          color: "success", icon: "bi-check-circle-fill",         message: "Spending is within a healthy range." }
};

/* Maps the filter button values to backend status keys. */
var FILTER_TO_STATUS = {
    "on-track": "on_track",
    "approaching": "approaching_limit",
    "almost": "almost_reached",
    "exceeded": "exceeded"
};

/* ---------- State ---------- */
var currentMonthValue = "";   // "YYYY-MM"
var activeFilter = "all";
var editingBudgetId = null;
var categoryBudgets = [];
var monthlyBudget = null;     // {id, amount, ...} for the selected month or null

/* ---------- Helpers ---------- */
function getMonthLabel(monthStr) {
    var parts = monthStr.split("-");
    var date = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, 1);
    return date.toLocaleDateString("en-US", { year: "numeric", month: "long" });
}

function getProgressClass(percentage) {
    if (percentage >= 100) return "bg-danger";
    if (percentage >= 90) return "bg-warning";
    if (percentage >= 70) return "bg-info";
    return "bg-success";
}

function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    var div = document.createElement("div");
    div.appendChild(document.createTextNode(String(str)));
    return div.innerHTML;
}

/* ---------- Data Loading ---------- */
async function loadBudgetPage() {
    var parts = currentMonthValue.split("-");
    var year = parseInt(parts[0], 10);
    var month = parseInt(parts[1], 10);
    var periodQuery = "?month=" + month + "&year=" + year;

    var label = document.getElementById("month-label");
    if (label) label.textContent = getMonthLabel(currentMonthValue);

    var results = await Promise.all([
        apiRequest("/budgets/summary/" + periodQuery),
        apiRequest("/budgets/categories/" + periodQuery),
        apiRequest("/budgets/alerts/" + periodQuery),
        apiRequest("/budgets/highest-risk/" + periodQuery),
        apiRequest("/budgets/insights/" + periodQuery),
        apiRequest("/budgets/monthly/?year=" + year)
    ]);

    if (!results[0].ok) { handleApiError(results[0]); return; }
    if (!results[1].ok) { handleApiError(results[1]); return; }

    var summary = results[0].data;
    categoryBudgets = results[1].data.categories || [];
    var alerts = results[2].ok ? (results[2].data.alerts || []) : [];
    var highestRisk = results[3].ok ? results[3].data : null;
    var insights = results[4].ok ? (results[4].data.insights || []) : [];

    monthlyBudget = null;
    if (results[5].ok) {
        var list = Array.isArray(results[5].data) ? results[5].data : (results[5].data.results || []);
        monthlyBudget = list.find(function (b) { return parseInt(b.month, 10) === month; }) || null;
    }

    renderSummaryCards(summary);
    renderMonthlyProgress(summary);
    renderCategoryBudgets();
    renderBudgetAlerts(alerts);
    renderBudgetInsight(highestRisk);
    renderBudgetSuggestions(insights);
}

/* ---------- Rendering ---------- */
function renderSummaryCards(summary) {
    var pct = summary.usage_percentage || 0;
    var status = STATUS_UI[summary.status] || STATUS_UI.on_track;

    var budgetEl = document.getElementById("sum-budget");
    var spentEl = document.getElementById("sum-spent");
    var remainEl = document.getElementById("sum-remaining");
    var usageEl = document.getElementById("sum-usage");
    var statusEl = document.getElementById("sum-status");

    if (budgetEl) budgetEl.textContent = formatINR(summary.monthly_budget);
    if (spentEl) spentEl.textContent = formatINR(summary.total_spent);

    var over = parseFloat(summary.over_budget);
    if (remainEl) {
        remainEl.textContent = over > 0
            ? "-" + formatINR(over)
            : formatINR(summary.remaining);
    }
    if (usageEl) usageEl.textContent = pct + "%";
    if (statusEl) {
        statusEl.textContent = status.label;
        statusEl.className = "badge bg-" + status.color;
    }
}

function renderMonthlyProgress(summary) {
    var pct = summary.usage_percentage || 0;
    var status = STATUS_UI[summary.status] || STATUS_UI.on_track;
    var over = parseFloat(summary.over_budget);

    var barEl = document.getElementById("monthly-progress-bar");
    var textEl = document.getElementById("monthly-progress-text");
    var spentEl = document.getElementById("monthly-spent-text");
    var remainEl = document.getElementById("monthly-remain-text");
    var statusEl = document.getElementById("monthly-status");
    var msgEl = document.getElementById("monthly-status-msg");

    if (barEl) {
        barEl.style.width = Math.min(pct, 100) + "%";
        barEl.className = "progress-bar " + getProgressClass(pct);
        barEl.setAttribute("aria-valuenow", Math.round(pct));
    }
    if (textEl) textEl.textContent = pct + "%";
    if (spentEl) spentEl.textContent = formatINR(summary.total_spent) + " of " + formatINR(summary.monthly_budget) + " spent";
    if (remainEl) {
        remainEl.textContent = over > 0
            ? formatINR(over) + " over budget"
            : formatINR(summary.remaining) + " remaining";
    }
    if (statusEl) {
        statusEl.textContent = status.label;
        statusEl.className = "badge bg-" + status.color;
    }
    if (msgEl) msgEl.textContent = parseFloat(summary.monthly_budget) > 0 ? status.message : "No monthly budget set for this month.";
}

function renderCategoryBudgets() {
    var container = document.getElementById("category-budgets-grid");
    var emptyState = document.getElementById("budget-empty-state");
    if (!container) return;

    var filtered = categoryBudgets.filter(function (item) {
        if (activeFilter === "all") return true;
        return item.status === FILTER_TO_STATUS[activeFilter];
    });

    if (filtered.length === 0) {
        container.innerHTML = "";
        if (emptyState) emptyState.classList.remove("d-none");
        return;
    }
    if (emptyState) emptyState.classList.add("d-none");

    var html = "";
    filtered.forEach(function (item) {
        var pct = item.usage_percentage || 0;
        var isOver = item.status === "exceeded";
        var status = STATUS_UI[item.status] || STATUS_UI.on_track;

        html += '<div class="col-md-6 col-lg-4" data-category-id="' + item.id + '">' +
            '<div class="card h-100 budget-category-card">' +
                '<div class="card-body">' +
                    '<div class="d-flex justify-content-between align-items-center mb-2">' +
                        '<h6 class="fw-semibold mb-0"><i class="bi bi-tag me-1 text-primary-custom"></i>' + escapeHTML(item.category_name || "Category") + "</h6>" +
                        '<span class="badge bg-' + status.color + '">' + status.label + "</span>" +
                    "</div>" +
                    '<div class="mb-2">' +
                        '<span class="h5 fw-bold">' + formatINR(item.spent) + "</span>" +
                        '<span class="text-secondary"> / ' + formatINR(item.budget) + "</span>" +
                    "</div>" +
                    '<div class="progress mb-2" style="height: 10px;" role="progressbar" ' +
                        'aria-valuenow="' + Math.round(pct) + '" aria-valuemin="0" aria-valuemax="100" ' +
                        'aria-label="' + escapeHTML(item.category_name) + ' budget usage">' +
                        '<div class="progress-bar ' + getProgressClass(pct) + '" style="width:' + Math.min(pct, 100) + '%;"></div>' +
                    "</div>" +
                    '<div class="d-flex justify-content-between small mb-3">' +
                        (isOver
                            ? '<span class="text-danger fw-semibold">' + formatINR(item.over_budget || Math.max(parseFloat(item.spent) - parseFloat(item.budget), 0)) + " over budget</span>"
                            : "<span class=\"text-secondary\">" + formatINR(item.remaining) + " remaining</span>"
                        ) +
                        '<span class="text-secondary">' + pct + "%</span>" +
                    "</div>" +
                    '<div class="d-flex gap-2">' +
                        '<button class="btn btn-sm btn-outline-primary flex-grow-1" onclick="openEditBudgetModal(' + item.id + ')" title="Edit budget">' +
                            '<i class="bi bi-pencil me-1"></i>Edit' +
                        "</button>" +
                        '<button class="btn btn-sm btn-outline-danger flex-grow-1" onclick="openDeleteBudgetModal(' + item.id + ')" title="Delete budget">' +
                            '<i class="bi bi-trash me-1"></i>Delete' +
                        "</button>" +
                    "</div>" +
                "</div>" +
            "</div>" +
        "</div>";
    });

    container.innerHTML = html;
}

function renderBudgetAlerts(alerts) {
    var container = document.getElementById("budget-alerts");
    if (!container) return;

    var html = "";
    alerts.forEach(function (alert) {
        var type = alert.type === "danger" ? "danger" : (alert.type === "warning" ? "warning" : "info");
        var icon = type === "danger" ? "bi-exclamation-triangle-fill" : (type === "warning" ? "bi-exclamation-circle-fill" : "bi-info-circle-fill");
        html += '<div class="alert alert-' + type + ' d-flex align-items-center mb-2" role="alert">' +
            '<i class="bi ' + icon + ' me-2"></i>' +
            "<span>" + escapeHTML(alert.message) + "</span>" +
        "</div>";
    });

    if (html === "") {
        html = '<div class="alert alert-success d-flex align-items-center mb-2" role="alert">' +
            '<i class="bi bi-check-circle-fill me-2"></i>' +
            "<span>All budgets are on track.</span>" +
        "</div>";
    }

    container.innerHTML = html;
}

function renderBudgetInsight(highestRisk) {
    var container = document.getElementById("budget-insight");
    if (!container) return;

    if (!highestRisk || !highestRisk.category) {
        container.innerHTML = '<p class="text-secondary small mb-0">No category budgets found for this month. Create one to see insights.</p>';
        return;
    }

    var remaining = Math.max(parseFloat(highestRisk.budget) - parseFloat(highestRisk.spent), 0);
    var isOver = highestRisk.usage_percentage >= 100;

    container.innerHTML =
        '<h6 class="fw-bold mb-2"><i class="bi bi-graph-up-arrow text-warning me-1"></i> Budget Insight</h6>' +
        '<p class="text-secondary small mb-2">' +
            "<strong>" + escapeHTML(highestRisk.category) + "</strong> is currently your highest-used category budget at <strong>" + highestRisk.usage_percentage + "%</strong>." +
        "</p>" +
        '<p class="small fw-semibold mb-0 ' + (isOver ? "text-danger" : "text-success") + '">' +
            (isOver
                ? "This budget has been exceeded."
                : "You have " + formatINR(remaining) + " remaining."
            ) +
        "</p>";
}

function renderBudgetSuggestions(insights) {
    var container = document.getElementById("budget-suggestions");
    if (!container) return;

    if (!insights.length) {
        container.innerHTML = '<p class="text-secondary small mb-0">Create budgets to receive personalized suggestions.</p>';
        return;
    }

    container.innerHTML = insights.map(function (text) {
        return '<div class="d-flex align-items-start gap-2 mb-2">' +
            '<i class="bi bi-lightbulb text-warning mt-1"></i>' +
            '<div><span class="text-secondary">' + escapeHTML(text) + "</span></div>" +
        "</div>";
    }).join("");
}

/* ---------- Filtering ---------- */
function initFilters() {
    document.querySelectorAll(".budget-filter-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
            document.querySelectorAll(".budget-filter-btn").forEach(function (b) { b.classList.remove("active"); });
            btn.classList.add("active");
            activeFilter = btn.getAttribute("data-filter");
            renderCategoryBudgets();
        });
    });
}

/* ---------- Month Selector ---------- */
function initMonthSelector() {
    var sel = document.getElementById("month-selector");
    if (!sel) return;

    var now = new Date();
    currentMonthValue = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
    sel.value = currentMonthValue;

    sel.addEventListener("change", function () {
        if (!sel.value) return;
        currentMonthValue = sel.value;
        loadBudgetPage();
    });
}

/* ---------- Monthly Budget CRUD ---------- */
function openMonthlyBudgetModal() {
    var title = document.getElementById("monthlyModalTitle");
    var monthInput = document.getElementById("monthly-budget-month");
    var amountInput = document.getElementById("monthly-budget-amount");
    var submitBtn = document.getElementById("monthly-submit-btn");

    if (title) title.textContent = "Set Monthly Budget";
    if (monthInput) monthInput.value = currentMonthValue;
    if (amountInput) amountInput.value = monthlyBudget ? parseFloat(monthlyBudget.amount) : "";
    if (submitBtn) submitBtn.textContent = "Save Budget";

    clearFormErrors("monthly-budget-form");
    var modal = new bootstrap.Modal(document.getElementById("monthlyBudgetModal"));
    modal.show();
}

async function saveMonthlyBudget(e) {
    e.preventDefault();
    clearFormErrors("monthly-budget-form");

    var monthInput = document.getElementById("monthly-budget-month");
    var amountInput = document.getElementById("monthly-budget-amount");
    var valid = true;

    if (!monthInput.value) {
        showFieldError(monthInput, "Month is required.");
        valid = false;
    }

    var amt = parseFloat(amountInput.value);
    if (!isNotEmpty(amountInput.value) || isNaN(amt) || amt <= 0) {
        showFieldError(amountInput, "Enter a valid amount greater than 0.");
        valid = false;
    }

    if (!valid) return;

    var parts = monthInput.value.split("-");
    var payload = { category: null, month: parseInt(parts[1], 10), year: parseInt(parts[0], 10), amount: amt };

    var res;
    if (monthlyBudget && monthInput.value === currentMonthValue) {
        res = await apiRequest("/budgets/monthly/" + monthlyBudget.id + "/", { method: "PATCH", body: { amount: amt } });
    } else {
        res = await apiRequest("/budgets/monthly/", { method: "POST", body: payload });
    }

    if (!res.ok) {
        if (res.status === 400 && res.data) {
            showFieldError(amountInput, extractApiErrorMessage(res.data) || "Could not save budget.");
        } else {
            handleApiError(res);
        }
        return;
    }

    var modalEl = document.getElementById("monthlyBudgetModal");
    var modal = bootstrap.Modal.getInstance(modalEl);
    if (modal) modal.hide();

    showAlert("Monthly budget saved successfully.", "success");

    var sel = document.getElementById("month-selector");
    if (sel) sel.value = monthInput.value;
    currentMonthValue = monthInput.value;
    loadBudgetPage();
}

/* ---------- Category Budget CRUD ---------- */
async function populateBudgetCategorySelect(selectedId) {
    var select = document.getElementById("cat-budget-category");
    if (!select) return;

    var res = await apiRequest("/expenses/categories/");
    var categories = res.ok ? (res.data || []) : [];

    select.innerHTML = '<option value="" selected disabled>Select a category</option>' + categories.map(function (cat) {
        var selected = selectedId !== undefined && String(cat.id) === String(selectedId) ? " selected" : "";
        return '<option value="' + cat.id + '"' + selected + ">" + escapeHTML(cat.name) + "</option>";
    }).join("");
}

async function openCreateCategoryModal() {
    editingBudgetId = null;
    var title = document.getElementById("catModalTitle");
    var catSelect = document.getElementById("cat-budget-category");
    var amountInput = document.getElementById("cat-budget-amount");
    var submitBtn = document.getElementById("cat-submit-btn");

    if (title) title.textContent = "Create Category Budget";
    if (amountInput) amountInput.value = "";
    if (submitBtn) submitBtn.textContent = "Create Budget";

    await populateBudgetCategorySelect();

    clearFormErrors("cat-budget-form");
    var modal = new bootstrap.Modal(document.getElementById("catBudgetModal"));
    modal.show();
}

async function openEditBudgetModal(id) {
    var item = categoryBudgets.find(function (c) { return c.id === id; });
    if (!item) return;

    // The card grid carries aggregated data only; find the raw budget via the API list.
    var parts = currentMonthValue.split("-");
    var res = await apiRequest("/budgets/categories/?month=" + parts[1] + "&year=" + parts[0]);
    var rawList = res.ok ? (Array.isArray(res.data) ? res.data : res.data.results || []) : [];
    var raw = rawList.find(function (b) { return b.id === id; }) || {};

    editingBudgetId = id;
    var title = document.getElementById("catModalTitle");
    var amountInput = document.getElementById("cat-budget-amount");
    var submitBtn = document.getElementById("cat-submit-btn");

    if (title) title.textContent = "Edit " + (item.category_name || "Category") + " Budget";
    if (amountInput) amountInput.value = parseFloat(raw.amount || item.budget);
    if (submitBtn) submitBtn.textContent = "Save Changes";

    await populateBudgetCategorySelect(raw.category);

    var catSelect = document.getElementById("cat-budget-category");
    if (catSelect) catSelect.disabled = true;

    clearFormErrors("cat-budget-form");
    var modal = new bootstrap.Modal(document.getElementById("catBudgetModal"));
    modal.show();
}

async function saveCategoryBudget(e) {
    e.preventDefault();
    clearFormErrors("cat-budget-form");

    var catSelect = document.getElementById("cat-budget-category");
    var amountInput = document.getElementById("cat-budget-amount");
    var valid = true;

    if (!editingBudgetId && !catSelect.value) {
        showFieldError(catSelect, "Please select a category.");
        valid = false;
    }

    var amt = parseFloat(amountInput.value);
    if (!isNotEmpty(amountInput.value) || isNaN(amt) || amt <= 0) {
        showFieldError(amountInput, "Enter a valid amount greater than 0.");
        valid = false;
    }

    if (!valid) return;

    var parts = currentMonthValue.split("-");
    var res;

    if (editingBudgetId !== null) {
        res = await apiRequest("/budgets/categories/" + editingBudgetId + "/", { method: "PATCH", body: { amount: amt } });
    } else {
        res = await apiRequest("/budgets/categories/", {
            method: "POST",
            body: { category: parseInt(catSelect.value, 10), month: parseInt(parts[1], 10), year: parseInt(parts[0], 10), amount: amt }
        });
    }

    if (!res.ok) {
        if (res.status === 400 && res.data) {
            showFieldError(editingBudgetId ? amountInput : catSelect, extractApiErrorMessage(res.data) || "Could not save budget.");
        } else {
            handleApiError(res);
        }
        return;
    }

    var wasEditing = editingBudgetId !== null;
    editingBudgetId = null;

    var modalEl = document.getElementById("catBudgetModal");
    var modal = bootstrap.Modal.getInstance(modalEl);
    if (modal) modal.hide();

    showAlert(wasEditing ? "Budget updated successfully." : "Budget created successfully.", "success");
    loadBudgetPage();
}

/* ---------- Delete ---------- */
function openDeleteBudgetModal(id) {
    var item = categoryBudgets.find(function (c) { return c.id === id; });
    if (!item) return;

    var nameEl = document.getElementById("delete-budget-name");
    var amountEl = document.getElementById("delete-budget-amount");
    if (nameEl) nameEl.textContent = item.category_name || "Category";
    if (amountEl) amountEl.textContent = formatINR(item.budget);

    var confirmBtn = document.getElementById("delete-budget-confirm");
    confirmBtn.setAttribute("data-id", id);

    var modal = new bootstrap.Modal(document.getElementById("deleteBudgetModal"));
    modal.show();
}

async function confirmDeleteBudget() {
    var btn = document.getElementById("delete-budget-confirm");
    var id = parseInt(btn.getAttribute("data-id"), 10);

    var res = await apiRequest("/budgets/categories/" + id + "/", { method: "DELETE" });
    var modalEl = document.getElementById("deleteBudgetModal");
    var modal = bootstrap.Modal.getInstance(modalEl);
    if (modal) modal.hide();

    if (!res.ok && res.status !== 404) {
        handleApiError(res);
        return;
    }

    showAlert("Budget deleted successfully.", "success");
    loadBudgetPage();
}

/* ---------- Form Helpers ---------- */
function showFieldError(input, msg) {
    input.classList.add("is-invalid");
    var fb = input.parentElement.querySelector(".invalid-feedback");
    if (fb) fb.textContent = msg;
}

function clearFormErrors(formId) {
    var form = document.getElementById(formId);
    if (!form) return;
    form.querySelectorAll(".is-invalid").forEach(function (el) { el.classList.remove("is-invalid"); });
}

/* ---------- Init ---------- */
document.addEventListener("DOMContentLoaded", async function () {
    if (!requireAuth()) return;

    initMonthSelector();
    initFilters();

    var monthlyForm = document.getElementById("monthly-budget-form");
    if (monthlyForm) monthlyForm.addEventListener("submit", saveMonthlyBudget);

    var catForm = document.getElementById("cat-budget-form");
    if (catForm) catForm.addEventListener("submit", saveCategoryBudget);

    var deleteConfirm = document.getElementById("delete-budget-confirm");
    if (deleteConfirm) deleteConfirm.addEventListener("click", confirmDeleteBudget);

    var loader = document.getElementById("budgets-loading");
    var content = document.getElementById("budgets-content");

    if (loader) loader.classList.remove("d-none");
    if (content) content.classList.add("d-none");

    await loadBudgetPage();

    if (loader) loader.classList.add("d-none");
    if (content) content.classList.remove("d-none");
});
