import { Badge } from './badge.jsx';
import { STATUS_TONES } from '../config/statuses.js';

// Shows a requirement status label in its agreed colour (config/statuses.js)
export function StatusBadge({ status }) {
  if (!status) return <Badge tone="neutral">Not available</Badge>;
  return <Badge tone={STATUS_TONES[status] ?? 'neutral'}>{status}</Badge>;
}
