/**
 * SmartSpend — Main JavaScript Utilities
 * Reusable helper functions for the frontend.
 */

/* ---------- Smooth Scrolling for Anchor Links ---------- */
document.addEventListener("DOMContentLoaded", function () {
    // Close mobile navbar when a link is clicked
    var navLinks = document.querySelectorAll(".navbar-nav .nav-link, .navbar-nav .btn");
    var navCollapse = document.querySelector(".navbar-collapse");

    navLinks.forEach(function (link) {
        link.addEventListener("click", function () {
            if (navCollapse && navCollapse.classList.contains("show")) {
                var bsCollapse = bootstrap.Collapse.getInstance(navCollapse);
                if (bsCollapse) bsCollapse.hide();
            }
        });
    });
});

/* ---------- Logout Links ---------- */
// Any element with .logout-link performs a real JWT logout instead of navigation.
document.addEventListener("click", function (e) {
    var link = e.target.closest(".logout-link");
    if (!link) return;
    e.preventDefault();
    if (typeof isLoggedIn === "function" && isLoggedIn()) {
        logoutUser();
    } else {
        window.location.href = "/login/";
    }
});

/**
 * Format an amount as Indian Rupees.
 * @param {number|string} amount
 * @param {boolean} [withDecimals=false] - Show 2 decimal places.
 * @returns {string}
 */
function formatINR(amount, withDecimals) {
    var value = parseFloat(amount);
    if (isNaN(value)) value = 0;
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: withDecimals ? 2 : 0,
        maximumFractionDigits: withDecimals ? 2 : 0
    }).format(value);
}

/** Map backend payment_method values to display labels. */
var PAYMENT_METHOD_LABELS = {
    cash: "Cash",
    upi: "UPI",
    debit_card: "Debit Card",
    credit_card: "Credit Card",
    bank_transfer: "Bank Transfer",
    other: "Other"
};

function paymentMethodLabel(method) {
    return PAYMENT_METHOD_LABELS[method] || method;
}

/**
 * Display a Bootstrap alert/message to the user.
 * @param {string} message - The message to display.
 * @param {string} type - Bootstrap alert type (success, danger, warning, info).
 * @param {string} containerId - ID of the element to append the alert to.
 */
function showAlert(message, type = "info", containerId = "alert-container") {
    const container = document.getElementById(containerId);
    if (!container) return;

    const alertId = "alert-" + Date.now();
    const alertHTML = `
        <div id="${alertId}" class="alert alert-${type} alert-dismissible fade show" role="alert">
            ${message}
            <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
        </div>
    `;
    container.insertAdjacentHTML("afterbegin", alertHTML);

    // Auto-dismiss after 5 seconds
    setTimeout(function () {
        const alertEl = document.getElementById(alertId);
        if (alertEl) {
            alertEl.classList.remove("show");
            setTimeout(function () { alertEl.remove(); }, 150);
        }
    }, 5000);
}

/**
 * Show a loading spinner overlay inside a target element.
 * @param {string} elementId - ID of the container to show loading in.
 */
function showLoading(elementId = "main-content") {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.innerHTML = `
        <div class="d-flex justify-content-center align-items-center py-5">
            <div class="spinner-border text-primary" role="status">
                <span class="visually-hidden">Loading...</span>
            </div>
        </div>
    `;
}

/**
 * Hide loading state (clears container content).
 * @param {string} elementId - ID of the container to clear.
 */
function hideLoading(elementId = "main-content") {
    const el = document.getElementById(elementId);
    if (el) el.innerHTML = "";
}

/**
 * Format a number as currency.
 * @param {number} amount - The amount to format.
 * @param {string} currency - Currency code (default: USD).
 * @returns {string} Formatted currency string.
 */
function formatCurrency(amount, currency = "USD") {
    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: currency,
    }).format(amount);
}

/**
 * Format a date string into a readable format.
 * @param {string|Date} dateInput - ISO date string or Date object.
 * @param {object} options - Intl.DateTimeFormat options.
 * @returns {string} Formatted date string.
 */
function formatDate(dateInput, options = {}) {
    const date = new Date(dateInput);
    const defaultOptions = { year: "numeric", month: "short", day: "numeric" };
    return date.toLocaleDateString("en-US", { ...defaultOptions, ...options });
}

/**
 * Simple debounce utility.
 * @param {Function} func - The function to debounce.
 * @param {number} wait - Delay in milliseconds.
 * @returns {Function} Debounced function.
 */
function debounce(func, wait = 300) {
    let timeout;
    return function executedFunction(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(function () { func.apply(this, args); }, wait);
    };
}

/**
 * Validate that a string is not empty after trimming.
 * @param {string} value - The value to check.
 * @returns {boolean}
 */
function isNotEmpty(value) {
    return value !== null && value !== undefined && value.toString().trim() !== "";
}

/**
 * Capitalize the first letter of a string.
 * @param {string} str - Input string.
 * @returns {string}
 */
function capitalize(str) {
    if (!str) return "";
    return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Generate a short unique ID (useful for temporary DOM element IDs).
 * @returns {string}
 */
function generateId() {
    return "id-" + Math.random().toString(36).substring(2, 9);
}
