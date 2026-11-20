import Slot from '../models/slot.js';
import AppError from './app-error.js';

// Gives back one seat in each group (never below 0)
export const releaseSeats = async (slotIds, { session = null, strict = false } = {}) => {
  if (strict && !session) throw new AppError(503, 'Strict seat changes require a MongoDB transaction');
  for (const id of slotIds) {
    const result = await Slot.updateOne({ _id: id, assignedCount: { $gt: 0 } }, { $inc: { assignedCount: -1 } }, { session });
    if (strict && result.matchedCount !== 1) throw new AppError(409, 'An assigned group changed. Reload before trying again.');
  }
};

// Takes one seat in each group, each "+1 only if not full", so a count can never go over capacity.
// All or nothing: if one is full by now, the seats already taken are given back.
// Returns the id of the group that was full, or null when every seat was taken.
export const takeSeats = async (slotIds, { session = null, strict = false } = {}) => {
  if (strict && !session) throw new AppError(503, 'Strict seat changes require a MongoDB transaction');
  const taken = [];
  for (const id of slotIds) {
    const slot = await Slot.findOneAndUpdate(
      { _id: id, $expr: { $lt: ['$assignedCount', '$maxCapacity'] } },
      { $inc: { assignedCount: 1 } },
      { session },
    );
    if (!slot) {
      // A strict transactional caller aborts all changes, rather than compensating a failed transaction.
      if (strict) throw new AppError(409, 'This group has no remaining seats. Reload before trying again.');
      await releaseSeats(taken, { session });
      return id;
    }
    taken.push(id);
  }
  return null;
};
