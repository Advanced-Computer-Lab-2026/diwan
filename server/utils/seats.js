import Slot from '../models/slot.js';

// Gives back one seat in each group (never below 0)
export const releaseSeats = async (slotIds) => {
  for (const id of slotIds) {
    await Slot.updateOne({ _id: id, assignedCount: { $gt: 0 } }, { $inc: { assignedCount: -1 } });
  }
};

// Takes one seat in each group, each "+1 only if not full", so a count can never go over capacity.
// All or nothing: if one is full by now, the seats already taken are given back.
// Returns the id of the group that was full, or null when every seat was taken.
export const takeSeats = async (slotIds) => {
  const taken = [];
  for (const id of slotIds) {
    const slot = await Slot.findOneAndUpdate(
      { _id: id, $expr: { $lt: ['$assignedCount', '$maxCapacity'] } },
      { $inc: { assignedCount: 1 } },
    );
    if (!slot) {
      await releaseSeats(taken);
      return id;
    }
    taken.push(id);
  }
  return null;
};
