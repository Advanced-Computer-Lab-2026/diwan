import { request } from './api.js';

// The first argument is the logged-in user, because the team's useResource hook passes it
// to every service function. It isn't used: the backend works out who you are itself.

// Req 34: the groups (Group 1 · Tutorial 8) the logged-in normal student can swap into, each with its weekly schedule
export function getEligibleSwapGroups(user, options) {
  return request('/swaps/eligible-groups', options);
}
