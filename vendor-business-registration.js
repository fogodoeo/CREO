'use strict';

// Formatting only: this does not verify registration with a public authority.
function normalizeBusinessRegistrationNumber(value) {
    if (typeof value !== 'string' || value.length > 100) {
        throw Object.assign(new Error('사업자등록번호 10자리를 입력해 주세요.'), {status: 422});
    }
    const normalized = value.replace(/[\s-]/g, '');
    if (normalized && !/^\d{10}$/.test(normalized)) {
        throw Object.assign(new Error('사업자등록번호 10자리를 입력해 주세요.'), {status: 422});
    }
    return normalized;
}

module.exports = {normalizeBusinessRegistrationNumber};
