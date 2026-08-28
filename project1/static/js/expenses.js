/**
 * SmartSpend — Expense Management
 * CRUD, filtering, sorting, pagination, and validation for expenses,
 * backed by the Django REST API (/api/expenses/).
 */

/* ---------- State ---------- */
var expenseState = {
    search: "",
    category: "",
    payment: "",
    dateFrom: "",
    dateTo: "",
    sort: "date-desc"
};
var currentPage = 1;
var pageResults = [];      // expenses on the current page
var totalCount = 0;
var totalPages = 1;
var categoriesCache = [];
var pendingDeleteId = null;

var SORT_ORDERING = {
    "date-desc": "-expense_date,-created_at",
    "date-asc": "expense_date",
    "amount-desc": "-amount",
    "amount-asc": "amount"
};

/* ---------- Categories ---------- */
async function loadCategories() {
    var res = await apiRequest("/expenses/categories/");
    if (!res.ok) {
        handleApiError(res);
        return [];
    }
    categoriesCache = res.data || [];
    return categoriesCache;
}

function categoryLabel(id) {
    var cat = categoriesCache.find(function (c) { return c.id === id; });
    return cat ? cat.name : "Unknown";
}

/**
 * Populate a select with the user's categories.
 * @param {HTMLSelectElement} selectEl
 * @param {string} placeholder - First option text.
 * @param {number|string} [selectedId] - Option to mark selected.
 */
function populateCategorySelect(selectEl, placeholder, selectedId) {
    if (!selectEl) return;
    var html = '<option value="" selected disabled>' + escapeHTML(placeholder) + "</option>";
    categoriesCache.forEach(function (cat) {
        var selected = selectedId !== undefined && String(cat.id) === String(selectedId) ? " selected" : "";
        html += '<option value="' + cat.id + '"' + selected + ">" + escapeHTML(cat.name) + "</option>";
    });
    selectEl.innerHTML = html;
}

/* ---------- List Page ---------- */
function buildExpenseQuery() {
    var params = new URLSearchParams();
    if (expenseState.search) params.set("search", expenseState.search);
    if (expenseState.category) params.set("category", expenseState.category);
    if (expenseState.payment) params.set("payment_method", expenseState.payment);
    if (expenseState.dateFrom) params.set("date_from", expenseState.dateFrom);
    if (expenseState.dateTo) params.set("date_to", expenseState.dateTo);
    if (SORT_ORDERING[expenseState.sort]) params.set("ordering", SORT_ORDERING[expenseState.sort]);
    params.set("page", currentPage);
    return params.toString();
}

async function fetchExpenses() {
    var res = await apiRequest("/expenses/?" + buildExpenseQuery());
    if (!res.ok) {
        handleApiError(res);
        return;
    }
    var data = res.data;
    // Endpoint is paginated; tolerate plain arrays just in case.
    if (Array.isArray(data)) {
        pageResults = data;
        totalCount = data.length;
        totalPages = 1;
    } else {
        pageResults = data.results || [];
        totalCount = data.count || 0;
        totalPages = Math.max(1, Math.ceil(totalCount / 10));
    }
    if (currentPage > totalPages) currentPage = totalPages;

    // Name sorting is not supported server-side; apply it to the current page.
    if (expenseState.sort === "name-asc" || expenseState.sort === "name-desc") {
        pageResults.sort(function (a, b) {
            var cmp = a.description.localeCompare(b.description);
            return expenseState.sort === "name-asc" ? cmp : -cmp;
        });
    }

    renderExpenses();
}

function renderExpenses() {
    var tbody = document.getElementById("expenses-tbody");
    var emptyState = document.getElementById("empty-state");
    var tableCard = document.getElementById("expenses-table-card");
    var paginationRow = document.getElementById("pagination-row");
    var showText = document.getElementById("showing-text");

    if (pageResults.length === 0) {
        if (tableCard) tableCard.classList.add("d-none");
        if (paginationRow) paginationRow.classList.add("d-none");
        if (emptyState) emptyState.classList.remove("d-none");
        if (showText) showText.textContent = "Showing 0 expenses";
        renderSummaryCards();
        return;
    }

    if (tableCard) tableCard.classList.remove("d-none");
    if (emptyState) emptyState.classList.add("d-none");

    var start = (currentPage - 1) * 10;
    var end = start + pageResults.length;
    if (showText) showText.textContent = "Showing " + (start + 1) + "-" + end + " of " + totalCount + " expenses";

    var html = "";
    pageResults.forEach(function (expense) {
        html += '<tr>' +
            '<td><div class="fw-semibold">' + escapeHTML(expense.description) + "</div>" +
            (expense.notes ? '<div class="small text-secondary">' + escapeHTML(expense.notes) + "</div>" : "") +
            "</td>" +
            '<td><span class="badge bg-secondary">' + escapeHTML(categoryLabel(expense.category)) + "</span></td>" +
            "<td>" + formatDate(expense.expense_date, { month: "short", day: "numeric", year: "numeric" }) + "</td>" +
            "<td>" + escapeHTML(paymentMethodLabel(expense.payment_method)) + "</td>" +
            '<td class="text-end fw-semibold">' + formatINR(expense.amount) + "</td>" +
            "<td class=\"text-center\">" +
                '<button class="btn btn-sm btn-outline-primary me-1" title="View Details" onclick="openExpenseDetails(' + expense.id + ')"><i class="bi bi-eye"></i></button>' +
                '<a href="/edit-expense/?id=' + expense.id + '" class="btn btn-sm btn-outline-primary me-1" title="Edit"><i class="bi bi-pencil"></i></a>' +
                '<button class="btn btn-sm btn-outline-danger" title="Delete" onclick="openDeleteModal(' + expense.id + ')"><i class="bi bi-trash"></i></button>' +
            "</td>" +
        "</tr>";
    });

    if (tbody) tbody.innerHTML = html;
    renderPagination();
}

function renderPagination() {
    var nav = document.getElementById("pagination-nav");
    var paginationRow = document.getElementById("pagination-row");
    if (!nav) return;

    if (totalPages <= 1) {
        if (paginationRow) paginationRow.classList.add("d-none");
        return;
    }
    if (paginationRow) paginationRow.classList.remove("d-none");

    var html = '<li class="page-item' + (currentPage === 1 ? " disabled" : "") + '">' +
        '<a class="page-link" href="#" onclick="goToPage(' + (currentPage - 1) + '); return false;">&laquo;</a></li>';

    for (var p = 1; p <= totalPages; p++) {
        html += '<li class="page-item' + (p === currentPage ? " active" : "") + '">' +
            '<a class="page-link" href="#" onclick="goToPage(' + p + '); return false;">' + p + "</a></li>";
    }

    html += '<li class="page-item' + (currentPage === totalPages ? " disabled" : "") + '">' +
        '<a class="page-link" href="#" onclick="goToPage(' + (currentPage + 1) + '); return false;">&raquo;</a></li>';

    nav.innerHTML = html;
}

function goToPage(page) {
    currentPage = Math.min(Math.max(1, page), totalPages);
    fetchExpenses();
    var card = document.getElementById("expenses-table-card");
    if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function renderSummaryCards() {
    var totalEl = document.getElementById("summary-total");
    var monthEl = document.getElementById("summary-month");
    var countEl = document.getElementById("summary-count");

    var allRes = await apiRequest("/expenses/summary/");
    if (allRes.ok && totalEl) totalEl.textContent = formatINR(allRes.data.total_expenses);
    if (allRes.ok && countEl) countEl.textContent = allRes.data.transaction_count;

    var now = new Date();
    var monthRes = await apiRequest("/expenses/summary/monthly/?year=" + now.getFullYear() + "&month=" + (now.getMonth() + 1));
    if (monthRes.ok && monthEl) monthEl.textContent = formatINR(monthRes.data.total_expenses);
}

/* ---------- Filters ---------- */
function initFilters() {
    var searchEl = document.getElementById("filter-search");
    var categoryEl = document.getElementById("filter-category");
    var paymentEl = document.getElementById("filter-payment");
    var dateFromEl = document.getElementById("filter-date-from");
    var dateToEl = document.getElementById("filter-date-to");
    var sortEl = document.getElementById("filter-sort");
    var clearBtn = document.getElementById("clear-filters");

    function resetAndFetch() {
        currentPage = 1;
        fetchExpenses();
    }

    if (searchEl) {
        searchEl.addEventListener("input", debounce(function () {
            expenseState.search = searchEl.value.trim();
            resetAndFetch();
        }, 300));
    }
    if (categoryEl) categoryEl.addEventListener("change", function () { expenseState.category = categoryEl.value; resetAndFetch(); });
    if (paymentEl) paymentEl.addEventListener("change", function () { expenseState.payment = paymentEl.value; resetAndFetch(); });
    if (dateFromEl) dateFromEl.addEventListener("change", function () { expenseState.dateFrom = dateFromEl.value; resetAndFetch(); });
    if (dateToEl) dateToEl.addEventListener("change", function () { expenseState.dateTo = dateToEl.value; resetAndFetch(); });
    if (sortEl) sortEl.addEventListener("change", function () { expenseState.sort = sortEl.value; resetAndFetch(); });

    if (clearBtn) {
        clearBtn.addEventListener("click", function () {
            expenseState = { search: "", category: "", payment: "", dateFrom: "", dateTo: "", sort: "date-desc" };
            if (searchEl) searchEl.value = "";
            if (categoryEl) categoryEl.value = "";
            if (paymentEl) paymentEl.value = "";
            if (dateFromEl) dateFromEl.value = "";
            if (dateToEl) dateToEl.value = "";
            if (sortEl) sortEl.value = "date-desc";
            resetAndFetch();
        });
    }
}

/* ---------- Delete ---------- */
function openDeleteModal(id) {
    pendingDeleteId = id;
    var expense = pageResults.find(function (e) { return e.id === id; }) || editingExpense;
    var nameEl = document.getElementById("delete-expense-name");
    if (nameEl && expense) nameEl.textContent = expense.description;
    var modal = new bootstrap.Modal(document.getElementById("deleteModal"));
    modal.show();
}

async function confirmDelete() {
    if (pendingDeleteId === null) return;
    var id = pendingDeleteId;
    pendingDeleteId = null;

    var res = await apiRequest("/expenses/" + id + "/", { method: "DELETE" });
    var modalEl = document.getElementById("deleteModal");
    var modal = bootstrap.Modal.getInstance(modalEl);
    if (modal) modal.hide();

    if (!res.ok && res.status !== 404) {
        handleApiError(res);
        return;
    }

    var page = document.body.getAttribute("data-page");
    if (page === "expenses-edit") {
        showAlert("Expense deleted. Redirecting...", "success");
        setTimeout(function () { window.location.href = "/expenses/"; }, 1200);
    } else {
        showAlert("Expense deleted successfully.", "success");
        fetchExpenses();
    }
}

/* ---------- Details Modal ---------- */
function openExpenseDetails(id) {
    var expense = pageResults.find(function (e) { return e.id === id; });
    if (!expense) return;

    var body = document.getElementById("details-body");
    body.innerHTML =
        '<table class="table table-borderless mb-0">' +
        '<tr><td class="text-secondary" style="width:140px;">Description</td><td class="fw-semibold">' + escapeHTML(expense.description) + "</td></tr>" +
        '<tr><td class="text-secondary">Category</td><td><span class="badge bg-secondary">' + escapeHTML(categoryLabel(expense.category)) + "</span></td></tr>" +
        '<tr><td class="text-secondary">Amount</td><td class="fw-bold text-primary-custom">' + formatINR(expense.amount) + "</td></tr>" +
        '<tr><td class="text-secondary">Payment</td><td>' + escapeHTML(paymentMethodLabel(expense.payment_method)) + "</td></tr>" +
        '<tr><td class="text-secondary">Date</td><td>' + formatDate(expense.expense_date, { weekday: "long", year: "numeric", month: "long", day: "numeric" }) + "</td></tr>" +
        (expense.notes ? '<tr><td class="text-secondary">Notes</td><td>' + escapeHTML(expense.notes) + "</td></tr>" : "") +
        "</table>";

    document.getElementById("details-edit-btn").href = "/edit-expense/?id=" + expense.id;
    var modal = new bootstrap.Modal(document.getElementById("detailsModal"));
    modal.show();
}

/* ---------- Form Validation ---------- */
function validateExpenseForm() {
    var desc = document.getElementById("exp-description");
    var amount = document.getElementById("exp-amount");
    var category = document.getElementById("exp-category");
    var date = document.getElementById("exp-date");

    var valid = true;

    if (!isNotEmpty(desc.value)) {
        showFieldError(desc, "Description is required.");
        valid = false;
    }

    var amt = parseFloat(amount.value);
    if (!isNotEmpty(amount.value) || isNaN(amt) || amt <= 0) {
        showFieldError(amount, "Enter a valid amount greater than 0.");
        valid = false;
    }

    if (!category.value) {
        showFieldError(category, "Please select a category.");
        valid = false;
    }

    if (!date.value) {
        showFieldError(date, "Date is required.");
        valid = false;
    } else if (date.value > new Date().toISOString().split("T")[0]) {
        showFieldError(date, "Date cannot be in the future.");
        valid = false;
    }

    return valid;
}

function collectExpenseForm() {
    return {
        description: document.getElementById("exp-description").value.trim(),
        amount: parseFloat(document.getElementById("exp-amount").value),
        category: parseInt(document.getElementById("exp-category").value, 10),
        expense_date: document.getElementById("exp-date").value,
        payment_method: document.getElementById("exp-payment").value,
        notes: document.getElementById("exp-notes") ? document.getElementById("exp-notes").value.trim() : ""
    };
}

/* ---------- Add Expense ---------- */
function initAddExpense() {
    var form = document.getElementById("add-expense-form");
    if (!form) return;

    populateCategorySelect(document.getElementById("exp-category"), "Select a category");

    var dateEl = document.getElementById("exp-date");
    if (dateEl) {
        dateEl.max = new Date().toISOString().split("T")[0];
        dateEl.value = dateEl.max;
    }

    form.addEventListener("submit", async function (e) {
        e.preventDefault();
        clearExpenseFormErrors();
        if (!validateExpenseForm()) return;

        var submitBtn = form.querySelector("button[type='submit']");
        var originalHTML = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Saving...';

        var res = await apiRequest("/expenses/", { method: "POST", body: collectExpenseForm() });

        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHTML;

        if (!res.ok) {
            handleApiError(res);
            return;
        }

        showAlert('Expense added successfully! <a href="/expenses/" class="alert-link">View all expenses</a>', "success");
        form.reset();
        if (dateEl) dateEl.value = new Date().toISOString().split("T")[0];
        populateCategorySelect(document.getElementById("exp-category"), "Select a category");
    });
}

/* ---------- Edit Expense ---------- */
var editingExpense = null;

async function initEditExpense() {
    var form = document.getElementById("edit-expense-form");
    if (!form) return;

    await loadCategories();
    populateCategorySelect(document.getElementById("exp-category"), "Select a category");

    var params = new URLSearchParams(window.location.search);
    var id = parseInt(params.get("id"), 10);
    if (!id || isNaN(id)) {
        showInvalidId();
        return;
    }

    var res = await apiRequest("/expenses/" + id + "/");
    if (!res.ok) {
        showInvalidId();
        return;
    }

    editingExpense = res.data;
    populateEditForm(editingExpense);

    var dateEl = document.getElementById("exp-date");
    if (dateEl) dateEl.max = new Date().toISOString().split("T")[0];

    form.addEventListener("submit", async function (e) {
        e.preventDefault();
        clearExpenseFormErrors();
        if (!validateExpenseForm()) return;

        var submitBtn = form.querySelector("button[type='submit']");
        var originalHTML = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Updating...';

        var updateRes = await apiRequest("/expenses/" + editingExpense.id + "/", {
            method: "PATCH",
            body: collectExpenseForm()
        });

        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHTML;

        if (!updateRes.ok) {
            handleApiError(updateRes);
            return;
        }

        editingExpense = updateRes.data;
        showAlert('Expense updated successfully! <a href="/expenses/" class="alert-link">Back to expenses</a>', "success");
    });

    var deleteBtn = document.getElementById("edit-delete-btn");
    if (deleteBtn) deleteBtn.addEventListener("click", function () { openDeleteModal(editingExpense.id); });
}

function populateEditForm(expense) {
    document.getElementById("exp-description").value = expense.description;
    document.getElementById("exp-amount").value = parseFloat(expense.amount);
    populateCategorySelect(document.getElementById("exp-category"), "Select a category", expense.category);
    document.getElementById("exp-date").value = expense.expense_date;
    document.getElementById("exp-payment").value = expense.payment_method;
    document.getElementById("exp-notes").value = expense.notes || "";
}

function showInvalidId() {
    var formCard = document.getElementById("edit-form-card");
    var notFound = document.getElementById("not-found-state");
    if (formCard) formCard.classList.add("d-none");
    if (notFound) notFound.classList.remove("d-none");
}

/* ---------- Form Helpers ---------- */
function showFieldError(input, msg) {
    input.classList.add("is-invalid");
    var fb = input.parentElement.querySelector(".invalid-feedback");
    if (fb) fb.textContent = msg;
}

function clearExpenseFormErrors() {
    document.querySelectorAll(".is-invalid").forEach(function (el) { el.classList.remove("is-invalid"); });
}

function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    var div = document.createElement("div");
    div.appendChild(document.createTextNode(String(str)));
    return div.innerHTML;
}

/* ---------- Init on Page Load ---------- */
document.addEventListener("DOMContentLoaded", async function () {
    if (!requireAuth()) return;

    var page = document.body.getAttribute("data-page");

    if (page === "expenses-list") {
        await loadCategories();
        var filterCat = document.getElementById("filter-category");
        if (filterCat) {
            filterCat.innerHTML = '<option value="">All Categories</option>' + categoriesCache.map(function (cat) {
                return '<option value="' + cat.id + '">' + escapeHTML(cat.name) + "</option>";
            }).join("");
        }
        initFilters();
        fetchExpenses();
    } else if (page === "expenses-add") {
        await loadCategories();
        initAddExpense();
    } else if (page === "expenses-edit") {
        initEditExpense();
    }
});
