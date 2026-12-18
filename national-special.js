'use strict';

// This one-off nationwide round does not change the five-region rotation.
const GRAND = Object.freeze({ familyId: 'national-cre', date: '2026-12-23', name: '전국 크레 대자랑', detail: '업체당 1마리' });
const isGrand = date => date === GRAND.date;
module.exports = { GRAND, isGrand };
