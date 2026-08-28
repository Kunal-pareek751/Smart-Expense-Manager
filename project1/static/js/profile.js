/**
 * SmartSpend — Profile page
 * Loads and updates the user profile via /api/profile/,
 * change-password via /api/auth/change-password/.
 */

function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    var div = document.createElement("div");
    div.appendChild(document.createTextNode(String(str)));
    return div.innerHTML;
}

var profileOriginal = null;

/* ---------- Loading ---------- */
async function loadProfile() {
    var res = await apiRequest("/profile/");
    if (!res.ok) {
        handleApiError(res);
        return;
    }
    profileOriginal = res.data;
    renderProfile(res.data);
    await loadStats();
}

function formatIncome(value) {
    var n = parseFloat(value);
    if (!n) return "Not set";
    return "Monthly income: " + formatINR(n);
}

function renderProfile(data) {
    var user = data.user;
    var profile = data.profile;

    setText("profile-name", [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username);
    setText("profile-email", user.email);
    setText("profile-occupation", profile.occupation || "—");

    // Form fields
    setValue("input-name", [user.first_name, user.last_name].filter(Boolean).join(" "));
    var emailInput = document.getElementById("input-email");
    if (emailInput) {
        emailInput.value = user.email;
        emailInput.title = "Email cannot be changed";
    }
    setValue("input-phone", profile.phone || "");
    setValue("input-occupation", profile.occupation || "");
    setValue("input-income", profile.monthly_income ? parseFloat(profile.monthly_income) : "");
    setValue("input-bio", profile.bio || "");
    updateBioCount();

    // About card
    var aboutList = document.querySelector(".col-lg-4 .list-unstyled");
    if (aboutList) {
        aboutList.innerHTML =
            '<li class="mb-2"><i class="bi bi-envelope me-2"></i>' + escapeHTML(user.email) + "</li>" +
            '<li class="mb-2"><i class="bi bi-telephone me-2"></i>' + escapeHTML(profile.phone || "Phone not set") + "</li>" +
            '<li class="mb-2"><i class="bi bi-briefcase me-2"></i>' + escapeHTML(profile.occupation || "Occupation not set") + "</li>" +
            '<li><i class="bi bi-currency-rupee me-2"></i>' + escapeHTML(formatIncome(profile.monthly_income)) + "</li>";
    }

    // Avatar
    var imgEl = document.getElementById("profile-image-display");
    var iconEl = document.getElementById("profile-icon-display");
    var removeBtn = document.getElementById("remove-image-btn");
    if (imgEl && profile.profile_image) {
        imgEl.src = profile.profile_image;
        imgEl.style.display = "block";
        if (iconEl) iconEl.style.display = "none";
        if (removeBtn) removeBtn.classList.remove("d-none");
    }
}

function setText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
}

function setValue(id, value) {
    var el = document.getElementById(id);
    if (el) el.value = value === null || value === undefined ? "" : value;
}

async function loadStats() {
    var now = new Date();

    var results = await Promise.all([
        apiRequest("/expenses/?page_size=1"),
        apiRequest("/reports/trend/?months=24"),
        apiRequest("/budgets/categories/?month=" + now.getMonth() + 1 + "&year=" + now.getFullYear()),
        apiRequest("/budgets/monthly/?year=" + now.getFullYear())
    ]);

    var expenseCount = results[0].ok && results[0].data && typeof results[0].data.count === "number"
        ? results[0].data.count
        : "—";

    var monthsTracked = "—";
    if (results[1].ok && Array.isArray(results[1].data.trend)) {
        monthsTracked = results[1].data.trend.filter(function (t) { return t.transaction_count > 0; }).length;
    }

    var budgetCount = 0;
    if (results[2].ok && results[2].data && Array.isArray(results[2].data.categories)) {
        budgetCount += results[2].data.categories.length;
    } else if (results[2].ok && Array.isArray(results[2].data)) {
        budgetCount += results[2].data.length;
    }
    if (results[3].ok) {
        var list = Array.isArray(results[3].data) ? results[3].data : (results[3].data.results || []);
        budgetCount += list.length;
    }

    setText("stat-expenses", String(expenseCount));
    setText("stat-budgets", String(budgetCount));
    setText("stat-months", String(monthsTracked));
}

/* ---------- Edit Mode ---------- */
function setProfileInputsDisabled(disabled) {
    ["input-name", "input-phone", "input-occupation", "input-income", "input-bio"].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.disabled = disabled;
    });
}

function toggleEditMode(editing) {
    setProfileInputsDisabled(!editing);

    var editBtn = document.getElementById("edit-profile-btn");
    var actions = document.getElementById("profile-edit-actions");
    if (editBtn) editBtn.classList.toggle("d-none", editing);
    if (actions) actions.classList.toggle("d-none", !editing);

    clearFieldErrors();
}

function cancelEdit() {
    if (profileOriginal) renderProfile(profileOriginal);
    toggleEditMode(false);
}

async function saveProfile() {
    clearFieldErrors();

    var nameInput = document.getElementById("input-name");
    var fullName = (nameInput.value || "").trim();
    if (fullName.length < 2) {
        showInvalid(nameInput, "Full name must be at least 2 characters.");
        return;
    }

    var parts = fullName.split(/\s+/);
    var firstName = parts.shift() || "";
    var lastName = parts.join(" ");

    var payload = {
        first_name: firstName,
        last_name: lastName,
        phone: getValue("input-phone").trim() || "",
        occupation: getValue("input-occupation").trim() || "",
        bio: getValue("input-bio").trim() || ""
    };

    var incomeRaw = getValue("input-income").trim();
    if (incomeRaw !== "") {
        var income = parseFloat(incomeRaw);
        if (isNaN(income) || income < 0) {
            showInvalid(document.getElementById("input-income"), "Enter a valid non-negative amount.");
            return;
        }
        payload.monthly_income = income;
    }

    var res = await apiRequest("/profile/", { method: "PATCH", body: payload });

    if (!res.ok) {
        applyServerErrors(res.data);
        showAlert(extractApiErrorMessage(res.data) || "Could not save your profile.", "danger", "profile-alert");
        return;
    }

    profileOriginal = { ...profileOriginal, user: res.data.user, profile: res.data.profile };
    renderProfile(profileOriginal);
    toggleEditMode(false);
    showAlert("Profile updated successfully.", "success", "profile-alert");
}

function getValue(id) {
    var el = document.getElementById(id);
    return el ? el.value : "";
}

function showInvalid(input, msg) {
    input.classList.add("is-invalid");
    var fb = input.parentElement.querySelector(".invalid-feedback") || input.closest(".col-12, .col-md-6")?.querySelector(".invalid-feedback");
    if (fb) {
        fb.style.display = "block";
        fb.textContent = msg;
    }
}

function clearFieldErrors() {
    document.querySelectorAll("#profile-form .is-invalid, #password-form .is-invalid").forEach(function (el) {
        el.classList.remove("is-invalid");
    });
    document.querySelectorAll("#profile-form .invalid-feedback, #password-form .invalid-feedback").forEach(function (fb) {
        fb.style.display = "none";
    });
}

function applyServerErrors(data) {
    if (!data || typeof data !== "object") return;
    var map = {
        phone: "input-phone",
        occupation: "input-occupation",
        monthly_income: "input-income",
        bio: "input-bio"
    };
    Object.keys(map).forEach(function (key) {
        if (data[key]) {
            var input = document.getElementById(map[key]);
            if (input) showInvalid(input, Array.isArray(data[key]) ? data[key][0] : String(data[key]));
        }
    });
}

/* ---------- Bio Counter ---------- */
function updateBioCount() {
    var bio = document.getElementById("input-bio");
    var counter = document.getElementById("bio-char-count");
    if (bio && counter) counter.textContent = bio.value.length + "/250";
}

/* ---------- Change Password ---------- */
function checkPasswordStrength(pw) {
    var checks = {
        uppercase: /[A-Z]/.test(pw),
        lowercase: /[a-z]/.test(pw),
        number: /\d/.test(pw),
        length: pw.length >= 8
    };

    Object.keys(checks).forEach(function (key) {
        var req = document.getElementById("req-" + key);
        if (req) {
            var icon = req.querySelector("i");
            req.classList.toggle("unmet", !checks[key]);
            req.classList.toggle("met", checks[key]);
            if (icon) icon.className = checks[key] ? "bi bi-check-circle-fill" : "bi bi-circle";
        }
    });

    var metCount = Object.values(checks).filter(Boolean).length;
    var bar = document.getElementById("pw-strength-bar");
    var label = document.getElementById("pw-strength-label");

    if (bar && label) {
        var levels = [
            { width: "0%", text: "", cls: "" },
            { width: "25%", text: "Weak", cls: "bg-danger" },
            { width: "50%", text: "Fair", cls: "bg-warning" },
            { width: "75%", text: "Good", cls: "bg-info" },
            { width: "100%", text: "Strong", cls: "bg-success" }
        ];
        var level = levels[metCount];
        bar.style.width = level.width;
        bar.className = "pw-strength-bar " + level.cls;
        label.textContent = pw ? level.text : "";
    }

    return metCount === 4;
}

async function changePassword(e) {
    e.preventDefault();
    clearFieldErrors();

    var currentPw = document.getElementById("current-password");
    var newPw = document.getElementById("new-password");
    var confirmPw = document.getElementById("confirm-new-password");

    var valid = true;
    if (!currentPw.value) {
        showInvalid(currentPw, "Current password is required.");
        valid = false;
    }
    if (!checkPasswordStrength(newPw.value)) {
        showInvalid(newPw, "Password must be 8+ chars with upper, lower, and number.");
        valid = false;
    }
    if (newPw.value !== confirmPw.value) {
        showInvalid(confirmPw, "Passwords do not match.");
        valid = false;
    }
    if (!valid) return;

    var res = await apiRequest("/auth/change-password/", {
        method: "POST",
        body: { old_password: currentPw.value, new_password: newPw.value, new_password2: confirmPw.value }
    });

    if (!res.ok) {
        var msg = extractApiErrorMessage(res.data) || "Could not change password.";
        if (res.data && res.data.old_password) {
            showInvalid(currentPw, "Old password is incorrect.");
        } else {
            showInvalid(newPw, msg);
        }
        return;
    }

    currentPw.value = newPw.value = confirmPw.value = "";
    checkPasswordStrength("");
    showAlert("Password changed successfully.", "success", "profile-alert");
}

/* ---------- Password Visibility ---------- */
function togglePasswordVisibility(inputId, btn) {
    var input = document.getElementById(inputId);
    if (!input) return;
    var isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    var icon = btn.querySelector("i");
    if (icon) icon.className = isHidden ? "bi bi-eye-slash" : "bi bi-eye";
}

/* ---------- Init ---------- */
document.addEventListener("DOMContentLoaded", async function () {
    if (!requireAuth()) return;

    var editBtn = document.getElementById("edit-profile-btn");
    if (editBtn) editBtn.addEventListener("click", function () { toggleEditMode(true); });

    var saveBtn = document.getElementById("save-profile-btn");
    if (saveBtn) saveBtn.addEventListener("click", saveProfile);

    var cancelBtn = document.getElementById("cancel-profile-btn");
    if (cancelBtn) cancelBtn.addEventListener("click", cancelEdit);

    var passwordForm = document.getElementById("password-form");
    if (passwordForm) passwordForm.addEventListener("submit", changePassword);

    var bio = document.getElementById("input-bio");
    if (bio) bio.addEventListener("input", updateBioCount);

    var newPw = document.getElementById("new-password");
    if (newPw) newPw.addEventListener("input", function () { checkPasswordStrength(newPw.value); });

    var imageInput = document.getElementById("profile-image-input");
    if (imageInput) {
        imageInput.addEventListener("change", function () {
            imageInput.value = "";
            showAlert("Profile photo upload is not available yet.", "info", "profile-alert");
        });
    }

    var removeImageBtn = document.getElementById("remove-image-btn");
    if (removeImageBtn) {
        removeImageBtn.addEventListener("click", function () {
            showAlert("Profile photo removal is not available yet.", "info", "profile-alert");
        });
    }

    await loadProfile();
});
