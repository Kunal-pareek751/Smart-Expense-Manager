/**
 * SmartSpend — Authentication Logic
 * Client-side validation, password strength, UI state management,
 * and JWT authentication against the Django REST API.
 */

/* ============================================================
   API Calls
   ============================================================ */

/**
 * Authenticate against POST /api/auth/login/.
 * The backend accepts the email address in the "username" field.
 * Stores access/refresh tokens on success.
 * @param {string} email
 * @param {string} password
 * @returns {object} apiRequest result ({ ok, status, data, message })
 */
async function performLogin(email, password) {
    var result = await apiRequest("/auth/login/", {
        method: "POST",
        skipAuth: true,
        body: { username: email.trim(), password: password }
    });
    if (result.ok && result.data && result.data.access) {
        setTokens(result.data.access, result.data.refresh);
    }
    return result;
}

/**
 * Create an account against POST /api/auth/register/,
 * then immediately log the user in for a smooth first experience.
 * @param {string} fullName
 * @param {string} email
 * @param {string} password
 * @returns {object} apiRequest result from the login step (or register failure)
 */
async function performRegistration(fullName, email, password) {
    var result = await apiRequest("/auth/register/", {
        method: "POST",
        skipAuth: true,
        body: {
            first_name: fullName.trim(),
            email: email.trim(),
            password: password,
            password2: password
        }
    });
    if (!result.ok) return result;
    return performLogin(email, password);
}

/* ============================================================
   Utility Functions
   ============================================================ */

/**
 * Validate email format.
 * @param {string} email
 * @returns {boolean}
 */
function validateEmail(email) {
    var pattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return pattern.test(email.trim());
}

/**
 * Validate password strength rules.
 * Returns an object with isValid and individual rule results.
 * @param {string} password
 * @returns {object}
 */
function validatePassword(password) {
    return {
        minLength: password.length >= 8,
        hasUppercase: /[A-Z]/.test(password),
        hasLowercase: /[a-z]/.test(password),
        hasNumber: /[0-9]/.test(password),
        get isValid() {
            return this.minLength && this.hasUppercase && this.hasLowercase && this.hasNumber;
        }
    };
}

/**
 * Calculate password strength level.
 * @param {string} password
 * @returns {string} "weak" | "medium" | "strong" | ""
 */
function checkPasswordStrength(password) {
    if (password.length === 0) return "";

    var score = 0;
    if (password.length >= 8) score++;
    if (password.length >= 12) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[a-z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;

    if (score <= 2) return "weak";
    if (score <= 4) return "medium";
    return "strong";
}

/**
 * Toggle password visibility between text and password.
 * @param {string} inputId - The password input element ID.
 * @param {string} iconId - The toggle icon element ID.
 */
function togglePasswordVisibility(inputId, iconId) {
    var input = document.getElementById(inputId);
    var icon = document.getElementById(iconId);
    if (!input || !icon) return;

    if (input.type === "password") {
        input.type = "text";
        icon.classList.remove("bi-eye");
        icon.classList.add("bi-eye-slash");
    } else {
        input.type = "password";
        icon.classList.remove("bi-eye-slash");
        icon.classList.add("bi-eye");
    }
    input.focus();
}

/**
 * Show a field-level validation error.
 * @param {string} fieldId - Input element ID.
 * @param {string} message - Error message.
 */
function showFieldError(fieldId, message) {
    var field = document.getElementById(fieldId);
    if (!field) return;

    field.classList.add("is-invalid");
    field.classList.remove("is-valid");

    var feedback = field.parentNode.querySelector(".invalid-feedback");
    if (!feedback) {
        feedback = document.createElement("div");
        feedback.className = "invalid-feedback";
        field.parentNode.appendChild(feedback);
    }
    feedback.textContent = message;
}

/**
 * Mark a field as valid.
 * @param {string} fieldId - Input element ID.
 */
function showFieldValid(fieldId) {
    var field = document.getElementById(fieldId);
    if (!field) return;

    field.classList.remove("is-invalid");
    field.classList.add("is-valid");

    var feedback = field.parentNode.querySelector(".invalid-feedback");
    if (feedback) feedback.textContent = "";
}

/**
 * Clear validation state from a field.
 * @param {string} fieldId - Input element ID.
 */
function clearFieldState(fieldId) {
    var field = document.getElementById(fieldId);
    if (!field) return;

    field.classList.remove("is-invalid", "is-valid");
    var feedback = field.parentNode.querySelector(".invalid-feedback");
    if (feedback) feedback.textContent = "";
}

/**
 * Show an auth-level alert (above the form).
 * @param {string} message
 * @param {string} type - Bootstrap alert type.
 * @param {string} containerId
 */
function showAuthAlert(message, type, containerId) {
    containerId = containerId || "alert-container";
    var container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML =
        '<div class="alert alert-' + type + ' alert-dismissible fade show" role="alert">' +
            message +
            '<button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>' +
        '</div>';
}

/**
 * Clear auth-level alerts.
 * @param {string} containerId
 */
function clearAuthAlert(containerId) {
    containerId = containerId || "alert-container";
    var container = document.getElementById(containerId);
    if (container) container.innerHTML = "";
}

/**
 * Set a submit button to loading state.
 * @param {string} buttonId
 * @param {string} loadingText
 * @returns {string} Original innerHTML to restore later.
 */
function setButtonLoading(buttonId, loadingText) {
    var btn = document.getElementById(buttonId);
    if (!btn) return "";
    var original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML =
        '<span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>' +
        loadingText;
    return original;
}

/**
 * Restore a submit button from loading state.
 * @param {string} buttonId
 * @param {string} originalHtml
 */
function setButtonReady(buttonId, originalHtml) {
    var btn = document.getElementById(buttonId);
    if (!btn) return;
    btn.disabled = false;
    btn.innerHTML = originalHtml;
}

/* ============================================================
   Login Form Validation
   ============================================================ */

/**
 * Validate the entire login form.
 * @returns {boolean} True if valid.
 */
function validateLoginForm() {
    var isValid = true;
    var email = document.getElementById("login-email");
    var password = document.getElementById("login-password");

    clearFieldState("login-email");
    clearFieldState("login-password");

    // Email
    if (!email.value.trim()) {
        showFieldError("login-email", "Please enter your email address.");
        isValid = false;
    } else if (!validateEmail(email.value)) {
        showFieldError("login-email", "Please enter a valid email address.");
        isValid = false;
    } else {
        showFieldValid("login-email");
    }

    // Password
    if (!password.value) {
        showFieldError("login-password", "Please enter your password.");
        isValid = false;
    } else if (password.value.length < 6) {
        showFieldError("login-password", "Password must contain at least 6 characters.");
        isValid = false;
    } else {
        showFieldValid("login-password");
    }

    return isValid;
}

/* ============================================================
   Register Form Validation
   ============================================================ */

/**
 * Validate the entire registration form.
 * @returns {boolean} True if valid.
 */
function validateRegisterForm() {
    var isValid = true;
    var fullName = document.getElementById("reg-fullname");
    var email = document.getElementById("reg-email");
    var password = document.getElementById("reg-password");
    var confirmPassword = document.getElementById("reg-confirm-password");
    var terms = document.getElementById("reg-terms");

    clearFieldState("reg-fullname");
    clearFieldState("reg-email");
    clearFieldState("reg-password");
    clearFieldState("reg-confirm-password");
    clearFieldState("reg-terms");

    // Full Name
    if (!fullName.value.trim()) {
        showFieldError("reg-fullname", "Please enter your full name.");
        isValid = false;
    } else if (fullName.value.trim().length < 2) {
        showFieldError("reg-fullname", "Name must contain at least 2 characters.");
        isValid = false;
    } else {
        showFieldValid("reg-fullname");
    }

    // Email
    if (!email.value.trim()) {
        showFieldError("reg-email", "Please enter your email address.");
        isValid = false;
    } else if (!validateEmail(email.value)) {
        showFieldError("reg-email", "Please enter a valid email address.");
        isValid = false;
    } else {
        showFieldValid("reg-email");
    }

    // Password
    var pwResult = validatePassword(password.value);
    if (!password.value) {
        showFieldError("reg-password", "Please create a password.");
        isValid = false;
    } else if (!pwResult.isValid) {
        showFieldError("reg-password", "Password must be at least 8 characters with uppercase, lowercase, and a number.");
        isValid = false;
    } else {
        showFieldValid("reg-password");
    }

    // Confirm Password
    if (!confirmPassword.value) {
        showFieldError("reg-confirm-password", "Please confirm your password.");
        isValid = false;
    } else if (confirmPassword.value !== password.value) {
        showFieldError("reg-confirm-password", "Passwords do not match.");
        isValid = false;
    } else {
        showFieldValid("reg-confirm-password");
    }

    // Terms
    if (!terms.checked) {
        showFieldError("reg-terms", "You must accept the Terms & Conditions.");
        isValid = false;
    } else {
        showFieldValid("reg-terms");
    }

    return isValid;
}

/**
 * Update the password strength indicator UI.
 * @param {string} passwordValue
 */
function updatePasswordStrengthUI(passwordValue) {
    var bar = document.getElementById("pw-strength-bar");
    var label = document.getElementById("pw-strength-label");
    var reqLen = document.getElementById("pw-req-length");
    var reqUpper = document.getElementById("pw-req-upper");
    var reqLower = document.getElementById("pw-req-lower");
    var reqNumber = document.getElementById("pw-req-number");

    if (!bar || !label) return;

    var strength = checkPasswordStrength(passwordValue);
    var result = validatePassword(passwordValue);

    // Update requirement checks
    setRequirement(reqLen, result.minLength);
    setRequirement(reqUpper, result.hasUppercase);
    setRequirement(reqLower, result.hasLowercase);
    setRequirement(reqNumber, result.hasNumber);

    // Update strength bar
    bar.className = "pw-strength-bar";
    label.textContent = "";
    label.className = "pw-strength-label small fw-semibold mt-1";

    if (passwordValue.length === 0) {
        bar.style.width = "0%";
        return;
    }

    if (strength === "weak") {
        bar.classList.add("pw-weak");
        bar.style.width = "33%";
        label.textContent = "Weak";
        label.classList.add("text-danger");
    } else if (strength === "medium") {
        bar.classList.add("pw-medium");
        bar.style.width = "66%";
        label.textContent = "Medium";
        label.classList.add("text-warning");
    } else {
        bar.classList.add("pw-strong");
        bar.style.width = "100%";
        label.textContent = "Strong";
        label.classList.add("text-success");
    }
}

/**
 * Set a requirement item's checked/unchecked state.
 * @param {HTMLElement} el
 * @param {boolean} met
 */
function setRequirement(el, met) {
    if (!el) return;
    if (met) {
        el.classList.add("met");
        el.classList.remove("unmet");
    } else {
        el.classList.add("unmet");
        el.classList.remove("met");
    }
}
