'use strict';

// Independent reads share a small concurrency budget. Keep the original order
// for ties (shipment timestamps and vendors with identical display names).
async function orderedReads(rows, read, limit = 4) {
    const results = new Array(rows.length);
    let next = 0;
    async function worker() {
        while (next < rows.length) {
            const index = next++;
            try { results[index] = await read(rows[index], index); }
            catch (error) { next = rows.length; throw error; }
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, rows.length) }, worker));
    return results;
}

module.exports = { orderedReads };
