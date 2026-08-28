/**
 * SmartSpend — Settings page
 * Tabs, display preferences, notification/privacy switches,
 * data export, and account actions via /api/profile/preferences/.
 */

function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    var div = document.createElement("div");
    div.appendChild(document.createTextNode(String(str)));
    return div.innerHTML;
}

/* ---------- Tabs ---------- */
function initTabs() {
    var buttons = document.querySelectorAll(".settings-tab-btn");
    buttons.forEach(function (btn) {
        btn.addEventListener("click", function () {
            var target = btn.getAttribute("data-settings-tab");

            document.querySelectorAll(".settings-section").forEach(function (section) {
                section.classList.toggle("active", section.id === "section-" + target);
            });
            document.querySelectorAll(".settings-tab-btn").forEach(function (b) {
                b.classList.toggle("active", b.getAttribute("data-settings-tab") === target);
            });

            // Update the mobile dropdown label
            var dropdownBtn = document.getElementById("settings-nav-dropdown");
            if (dropdownBtn) {
                var icon = btn.querySelector("i") ? btn.querySelector("i").outerHTML : "";
                var label = btn.textContent.trim();
                dropdownBtn.innerHTML = '<i class="bi bi-list-ul me-2"></i>' + escapeHTML(label);
                if (!icon) dropdownBtn.innerHTML = escapeHTML(label);
            }
        });
    });
}

/* ---------- Load Preferences ---------- */
async function loadPreferences() {
    var res = await apiRequest("/profile/preferences/");
    if (!res.ok) {
        handleApiError(res);
        return;
    }
    applyPreferences(res.data);
}

function applyPreferences(prefs) {
    setSelect("pref-currency", prefs.currency);
    setSelect("pref-date-format", prefs.date_format);
    setSelect("pref-first-day", prefs.first_day_of_week);
    setSelect("pref-theme", prefs.theme);

    setToggle("toggle-budget-alerts", prefs.budget_alerts);
    setToggle("toggle-budget-exceeded", prefs.budget_exceeded_alerts);
    setToggle("toggle-monthly-report", prefs.monthly_report);
    setToggle("toggle-spending-insights", prefs.spending_insights);
    setToggle("toggle-product-updates", prefs.product_updates);
    setToggle("toggle-analytics", prefs.analytics);
    setToggle("toggle-personalized", prefs.personalized_insights);
    setToggle("toggle-private-data", prefs.private_financial_data);

    var threshold = document.getElementById("budget-threshold");
    if (threshold && prefs.budget_threshold !== null && prefs.budget_threshold !== undefined) {
        threshold.value = prefs.budget_threshold;
        updateThresholdUI(parseInt(prefs.budget_threshold, 10));
    }

    updatePreviews();
}

function setSelect(id, value) {
    var el = document.getElementById(id);
    if (el && value) el.value = value;
}

function setToggle(id, value) {
    var el = document.getElementById(id);
    if (el) el.checked = Boolean(value);
}

/* ---------- Previews ---------- */
function updatePreviews() {
    var currencySel = document.getElementById("pref-currency");
    var dateSel = document.getElementById("pref-date-format");

    if (currencySel) {
        var code = currencySel.value || "INR";
        var formatted;
        try {
            formatted = new Intl.NumberFormat("en-IN", { style: "currency", currency: code, maximumFractionDigits: 0 }).format(1500);
        } catch (e) {
            formatted = "1,500";
        }
        setText("currency-preview-value", formatted);
    }

    if (dateSel) {
        var now = new Date();
        var dd = String(now.getDate()).padStart(2, "0");
        var mm = String(now.getMonth() + 1).padStart(2, "0");
        var yyyy = now.getFullYear();
        var map = {
            "DD/MM/YYYY": dd + "/" + mm + "/" + yyyy,
            "MM/DD/YYYY": mm + "/" + dd + "/" + yyyy,
            "YYYY-MM-DD": yyyy + "-" + mm + "-" + dd
        };
        setText("date-format-preview", map[dateSel.value] || map["DD/MM/YYYY"]);
    }
}

function setText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
}

/* ---------- Save Display Preferences ---------- */
async function savePreferences() {
    var payload = {
        currency: getValue("pref-currency"),
        date_format: getValue("pref-date-format"),
        first_day_of_week: getValue("pref-first-day"),
        theme: getValue("pref-theme")
    };

    var res = await apiRequest("/profile/preferences/", { method: "PATCH", body: payload });

    if (!res.ok) {
        showAlert(extractApiErrorMessage(res.data) || "Could not save preferences.", "danger", "settings-alert");
        return;
    }

    showAlert("Preferences saved successfully.", "success", "settings-alert");
}

function getValue(id) {
    var el = document.getElementById(id);
    return el ? el.value : "";
}

/* ---------- Toggle Syncing ---------- */
var TOGGLE_FIELD_MAP = {
    "toggle-budget-alerts": "budget_alerts",
    "toggle-budget-exceeded": "budget_exceeded_alerts",
    "toggle-monthly-report": "monthly_report",
    "toggle-spending-insights": "spending_insights",
    "toggle-product-updates": "product_updates",
    "toggle-analytics": "analytics",
    "toggle-personalized": "personalized_insights",
    "toggle-private-data": "private_financial_data"
};

function initToggles() {
    Object.keys(TOGGLE_FIELD_MAP).forEach(function (toggleId) {
        var el = document.getElementById(toggleId);
        if (!el) return;
        el.addEventListener("change", async function () {
            var payload = {};
            payload[TOGGLE_FIELD_MAP[toggleId]] = el.checked;

            var res = await apiRequest("/profile/preferences/", { method: "PATCH", body: payload });
            if (!res.ok) {
                el.checked = !el.checked;
                showAlert(extractApiErrorMessage(res.data) || "Could not save setting.", "danger", "settings-alert");
            }
        });
    });

    var threshold = document.getElementById("budget-threshold");
    if (threshold) {
        threshold.addEventListener("input", function () {
            updateThresholdUI(parseInt(threshold.value, 10));
        });
        threshold.addEventListener("change", async function () {
            var res = await apiRequest("/profile/preferences/", {
                method: "PATCH",
                body: { budget_threshold: parseInt(threshold.value, 10) }
            });
            if (!res.ok) {
                showAlert(extractApiErrorMessage(res.data) || "Could not save threshold.", "danger", "settings-alert");
            }
        });
    }

    ["pref-currency", "pref-date-format"].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.addEventListener("change", updatePreviews);
    });
}

function updateThresholdUI(value) {
    setText("threshold-value", value + "%");

    var desc = document.getElementById("threshold-description");
    if (desc) {
        desc.textContent = "You'll receive a budget warning when spending reaches " + value + "% of your limit.";
    }
}

/* ---------- Data Export ---------- */
async function exportData() {
    var results = await Promise.all([
        apiRequest("/profile/"),
        apiRequest("/expenses/summary/"),
        apiRequest("/reports/monthly/")
    ]);

    var exportPayload = {
        exported_at: new Date().toISOString(),
        application: "SmartSpend"
    };
    if (results[0].ok) {
        exportPayload.profile = results[0].data.profile;
        exportPayload.preferences = results[0].data.preferences;
        exportPayload.user = { first_name: results[0].data.user.first_name, email: results[0].data.user.email };
    }
    if (results[1].ok) exportPayload.expense_summary = results[1].data;
    if (results[2].ok) exportPayload.current_month = results[2].data;

    var blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: "application/json" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "smartspend-data-export.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);

    showAlert("Your data has been exported.", "success", "settings-alert");
}

/* ---------- Account Actions ---------- */
function initLogout() {
    var logoutBtn = document.getElementById("logout-btn");
    var confirmBtn = document.getElementById("confirm-logout-btn");
    if (!logoutBtn || !confirmBtn) return;

    logoutBtn.addEventListener("click", function () {
        new bootstrap.Modal(document.getElementById("logout-modal")).show();
    });

    confirmBtn.addEventListener("click", async function () {
        confirmBtn.disabled = true;
        await logoutUser();
    });
}

function initDeleteAccount() {
    var deleteBtn = document.getElementById("delete-account-btn");
    var confirmDeleteBtn = document.getElementById("confirm-delete-btn");
    if (!deleteBtn || !confirmDeleteBtn) return;

    deleteBtn.addEventListener("click", function () {
        new bootstrap.Modal(document.getElementById("delete-modal")).show();
    });

    confirmDeleteBtn.addEventListener("click", function () {
        var modalEl = document.getElementById("delete-modal");
        var modal = bootstrap.Modal.getInstance(modalEl);
        if (modal) modal.hide();
        showAlert("Account deletion is not available yet. Contact support to remove your account.", "warning", "settings-alert");
    });
}

/* ---------- Init ---------- */
document.addEventListener("DOMContentLoaded", async function () {
    if (!requireAuth()) return;

    initTabs();
    initToggles();
    initLogout();
    initDeleteAccount();

    var savePrefsBtn = document.getElementById("save-preferences-btn");
    if (savePrefsBtn) savePrefsBtn.addEventListener("click", savePreferences);

    var exportBtn = document.getElementById("export-data-btn");
    if (exportBtn) exportBtn.addEventListener("click", exportData);

    var sessionsBtn = document.getElementById("log-out-sessions-btn");
    if (sessionsBtn) {
        sessionsBtn.addEventListener("click", function () {
            showAlert("Remote session management is not available yet.", "info", "settings-alert");
        });
    }

    await loadPreferences();
});
