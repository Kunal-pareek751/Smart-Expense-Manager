/**
 * SmartSpend — API Client
 * Central JWT-aware fetch wrapper. All page scripts call apiRequest();
 * no page should call fetch() directly.
 *
 * Contract:
 *   Resolves { ok: true, status, data } on 2xx responses.
 *   Resolves { ok: false, status, data, message } on any failure.
 *
 * Auth flow:
 *   - Access token sent as "Authorization: Bearer <access>" when present.
 *   - On 401 the access token is refreshed ONCE via /auth/token/refresh/
 *     and the request retried; a failed refresh clears tokens and
 *     redirects to login (never loops).
 */

/* ---------- Token storage ---------- */

var TOKEN_STORAGE_KEYS = {
    access: "smartspend_access_token",
    refresh: "smartspend_refresh_token"
};

function getAccessToken() {
    return localStorage.getItem(TOKEN_STORAGE_KEYS.access);
}

function getRefreshToken() {
    return localStorage.getItem(TOKEN_STORAGE_KEYS.refresh);
}

function setTokens(access, refresh) {
    if (access) localStorage.setItem(TOKEN_STORAGE_KEYS.access, access);
    if (refresh) localStorage.setItem(TOKEN_STORAGE_KEYS.refresh, refresh);
}

function clearTokens() {
    localStorage.removeItem(TOKEN_STORAGE_KEYS.access);
    localStorage.removeItem(TOKEN_STORAGE_KEYS.refresh);
}

function isLoggedIn() {
    return Boolean(getAccessToken());
}

/** Guard for protected pages: bounce to login when no token exists. */
function requireAuth() {
    if (!isLoggedIn()) {
        window.location.href = "/login/";
        return false;
    }
    return true;
}

/* ---------- Core request helper ---------- */

async function rawApiRequest(endpoint, options) {
    var url = API_CONFIG.BASE_URL + endpoint;
    var headers = Object.assign({ "Accept": "application/json" }, options.headers || {});
    if (options.body !== undefined && !(options.body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
    }

    var token = getAccessToken();
    if (token && !options.skipAuth) {
        headers["Authorization"] = "Bearer " + token;
    }

    var controller = new AbortController();
    var timeoutId = setTimeout(function () { controller.abort(); }, API_CONFIG.TIMEOUT);

    try {
        var response = await fetch(url, {
            method: options.method || "GET",
            headers: headers,
            body: options.body instanceof FormData ? options.body : (options.body !== undefined ? JSON.stringify(options.body) : undefined),
            signal: controller.signal
        });
        clearTimeout(timeoutId);

        var data = null;
        if (response.status !== 204) {
            data = await response.json().catch(function () { return null; });
        }

        if (!response.ok) {
            return {
                ok: false,
                status: response.status,
                data: data,
                message: extractApiErrorMessage(data) || httpStatusMessage(response.status)
            };
        }
        return { ok: true, status: response.status, data: data };
    } catch (err) {
        clearTimeout(timeoutId);
        if (err.name === "AbortError") {
            return { ok: false, status: 0, data: null, message: "The server took too long to respond. Please try again." };
        }
        return { ok: false, status: 0, data: null, message: "Cannot reach the server. Check your connection and that the backend is running." };
    }
}

/**
 * Refresh the access token using the stored refresh token.
 * Returns true when a new access token was stored.
 */
async function refreshAccessToken() {
    var refreshToken = getRefreshToken();
    if (!refreshToken) return false;

    try {
        var response = await fetch(API_CONFIG.BASE_URL + "/auth/token/refresh/", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify({ refresh: refreshToken })
        });
        if (!response.ok) return false;
        var data = await response.json();
        if (!data || !data.access) return false;
        setTokens(data.access, null);
        return true;
    } catch (err) {
        return false;
    }
}

/**
 * Perform an API request with automatic single-retry after a token refresh.
 * @param {string} endpoint - Path beginning with "/" (e.g., "/expenses/").
 * @param {object} options - { method, body, headers, skipAuth }
 */
async function apiRequest(endpoint, options) {
    options = options || {};
    var result = await rawApiRequest(endpoint, options);

    if (result.status === 401 && !options.skipAuth && !options._retried && getRefreshToken()) {
        var refreshed = await refreshAccessToken();
        if (refreshed) {
            options._retried = true;
            result = await rawApiRequest(endpoint, options);
        } else {
            clearTokens();
            redirectAfterSessionExpiry();
        }
    }
    return result;
}

function redirectAfterSessionExpiry() {
    var here = window.location.pathname;
    if (here.indexOf("/login/") === 0 || here.indexOf("/register/") === 0 || here === "/") return;
    window.location.href = "/login/";
}

/* ---------- Logout ---------- */

/** Blacklist the refresh token server-side, clear local tokens, go to login. */
async function logoutUser() {
    var refreshToken = getRefreshToken();
    if (refreshToken) {
        await rawApiRequest("/auth/logout/", {
            method: "POST",
            body: { refresh: refreshToken },
            skipAuth: true
        }).catch(function () { /* ignore network errors during logout */ });
    }
    clearTokens();
    window.location.href = "/login/";
}

/* ---------- Error message extraction ---------- */

function httpStatusMessage(status) {
    switch (status) {
        case 0: return "Cannot reach the server.";
        case 400: return "Please check the submitted values.";
        case 401: return "Your session has expired. Please log in again.";
        case 403: return "You do not have permission to perform this action.";
        case 404: return "The requested item was not found.";
        case 429: return "Too many requests. Please wait a moment and try again.";
        default:
            if (status >= 500) return "Server error. Please try again later.";
            return "Something went wrong. Please try again.";
    }
}

/**
 * Flatten any DRF error payload shape into one readable string.
 * Handles: {"detail": "..."}, {"error": "..."}, {"field": ["msg"]},
 * nested objects, arrays, and plain strings.
 */
function extractApiErrorMessage(data) {
    if (data === null || data === undefined) return "";
    if (typeof data === "string") return data;
    if (Array.isArray(data)) {
        return data.map(extractApiErrorMessage).filter(Boolean).join(" ");
    }
    if (typeof data === "object") {
        if (typeof data.detail === "string") return data.detail;
        if (typeof data.error === "string") return data.error;
        if (typeof data.message === "string") return data.message;
        var parts = [];
        Object.keys(data).forEach(function (key) {
            var value = data[key];
            var text = extractApiErrorMessage(value);
            if (text) parts.push(key.replace(/_/g, " ") + ": " + text);
        });
        return parts.join(" ");
    }
    return "";
}

/**
 * Show an alert for a failed API result.
 * @param {object} result - The { ok:false, ... } object from apiRequest().
 * @param {string} containerId - Alert container element id.
 */
function handleApiError(result, containerId) {
    var message = (result && result.message) || httpStatusMessage(result ? result.status : 0);
    showAlert(message, "danger", containerId || "alert-container");
}
