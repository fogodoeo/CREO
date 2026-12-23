'use strict';

// This one-off nationwide round does not change the five-region rotation.
const GRAND = Object.freeze({ familyId: 'national-cre', date: '2026-12-23', name: '전국 크레 대자랑', detail: '업체당 1마리' });
const isGrand = date => date === GRAND.date;
// These are root-channel vendor IDs, not display names or login credentials.
// A role alone never allocates a slot. The operator must assign a specific date.
const HATCH_LAB = 'nv-1ed6c2d672b0403fb84ddd7db292b722';
const panelOnlyIds = new Set([
  'va-1f5076c05fbd46e6a08d1228cefd6c5a', // AMJI
  HATCH_LAB,
]);
const isPanelOnly = id => panelOnlyIds.has(id);
// 크레용 대구본점 keeps its ordinary grand-round entry. Its additional panel
// is available only after an operator assigns a slot on this date.
const DAEGU_MAIN = 'va-f1c154d3e683440cb75da6c4a79087f4';
const canGrandPanel = id => isPanelOnly(id) || id===DAEGU_MAIN;
module.exports = { GRAND, isGrand, isPanelOnly, canGrandPanel, HATCH_LAB };
