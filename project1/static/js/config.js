/**
 * SmartSpend — Configuration
 * Central configuration for API endpoints and app settings.
 * Request handling lives in api.js; this file only holds constants.
 */

var API_CONFIG = {
    BASE_URL: "http://127.0.0.1:8000/api",
    TIMEOUT: 15000
};

var APP_CONFIG = {
    appName: "SmartSpend",
    currency: "INR",
    currencySymbol: "\u20B9",
    dateFormat: "DD/MM/YYYY",
    itemsPerPage: 10
};
