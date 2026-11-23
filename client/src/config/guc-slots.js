// The five standard GUC teaching slots (sprint 1 feedback: one standard timing format everywhere).
// Times are "HH:mm", Cairo time, matching Slot.sessions[].startTime / endTime on the server.
export const GUC_SLOTS = Object.freeze([
  { number: 1, startTime: '08:15', endTime: '09:45' },
  { number: 2, startTime: '10:00', endTime: '11:30' },
  { number: 3, startTime: '11:45', endTime: '13:15' },
  { number: 4, startTime: '13:45', endTime: '15:15' },
  { number: 5, startTime: '15:45', endTime: '17:15' },
].map(Object.freeze));

export const CUSTOM_SLOT = 'custom';

export const formatGucSlot = (slot) => `Slot ${slot.number} (${slot.startTime}–${slot.endTime})`;

export const findGucSlot = (number) => GUC_SLOTS.find((slot) => slot.number === Number(number)) ?? null;

// The standard slot whose times match exactly, or null for a custom time range
export const gucSlotFor = (startTime, endTime) =>
  GUC_SLOTS.find((slot) => slot.startTime === startTime && slot.endTime === endTime) ?? null;

// The value a slot picker shows: '' when nothing is chosen, a slot number, or CUSTOM_SLOT
export const slotChoiceFor = ({ startTime, endTime, custom }) => {
  if (custom) return CUSTOM_SLOT;
  if (!startTime && !endTime) return '';
  return gucSlotFor(startTime, endTime)?.number ?? CUSTOM_SLOT;
};

// A short label for any time range: "Slot 2" for a standard slot, otherwise "10:30–12:00"
export const formatTimeRange = (startTime, endTime) => {
  const slot = gucSlotFor(startTime, endTime);
  return slot ? `Slot ${slot.number} (${startTime}–${endTime})` : `${startTime}–${endTime}`;
};
