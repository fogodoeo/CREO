'use strict';

const { date } = require('./delivery-schedule-core');
const today = time => new Date(Number(time) + 9 * 3600000).toISOString().slice(0, 10);
// The January schedule introduces an eight-day lead for vendor submissions.
// Work in KST calendar days, independent of the host timezone or time of day.
const LEAD_DAYS = 8;
function pending(day, time) {
    if (!day || day < '2027-01-01' || date(day) !== day) return '';
    const opensOn = new Date(Date.parse(day+'T00:00:00Z') - LEAD_DAYS*86400000).toISOString().slice(0,10);
    return today(time) < opensOn ? opensOn : '';
}

// Only a saved auction date is a schedule. Never infer it from a URL, an
// imported lot, a shipping date or the currently selected broadcast.
function scheduledDate(channel) {
    if (!channel || channel.dataAdapter !== 'platform' || channel.id === 'national-cre' || channel.nationalRound) return '';
    return date(channel.shippingDefaults?.deliverySchedule?.auctionDate);
}
function schedulable(channel) {
    return channel?.dataAdapter === 'platform' && ['draft', 'active'].includes(channel.status) &&
        channel.features?.auction !== false && channel.features?.shipping !== false &&
        !/(?:^|-)(?:preview|demo|test|sandbox)(?:-|$)/.test(channel.id);
}
function followsSchedule(setting) {
    return setting == null || (setting.intakeMode === 'schedule' && !Object.hasOwn(setting, 'open'));
}
function windowFor(channel, setting, time, regional = false) {
    const endsOn = scheduledDate(channel);
    const automatic = followsSchedule(setting) && schedulable(channel) && (!!endsOn || regional);
    const ended = !!endsOn && endsOn < today(time);
    const open = !ended && (automatic || setting?.open === true);
    // An expired open flag still needs closing when a show is archived.
    return {open, ...(ended && setting?.open === true ? {configuredOpen:true} : {}), ...(endsOn ? {endsOn} : {}), ...(automatic ? {automatic:true} : {}), ...(ended ? {ended:true} : {})};
}
function accepting(policy, time) {
    return policy?.open === true && (!policy.endsOn || policy.endsOn >= today(time)) &&
        (!policy.closesAt || time < Date.parse(policy.closesAt));
}
module.exports = { today, pending, scheduledDate, schedulable, followsSchedule, windowFor, accepting };
