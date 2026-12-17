// Scheduled work, in dependency order. Safe to run on any schedule and from several instances.
const intel = require("./intel");
const automation = require("./automation");

async function runMaintenance() {
  const sweep = await intel.sweep();
  let reminders = 0, reorders = 0;
  try { reminders = await automation.onCartsAbandoned(sweep.abandonedIds); } catch (e) { console.error("[jobs] cart reminders:", e.message); }
  try { reorders = await automation.scanReorderDue(); } catch (e) { console.error("[jobs] reorder scan:", e.message); }
  const queue = await automation.processQueue();
  const { abandonedIds, ...rest } = sweep;
  return { ...rest, cartRemindersQueued: reminders, reorderRemindersQueued: reorders, queue };
}

// Light, frequent tick: only drain the queue.
const runQueue = () => automation.processQueue();

module.exports = { runMaintenance, runQueue };
