import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/auth-context.jsx';

// Req 122: return to the Coordinator's exact queue after reviewing an item.
export function usePendingWorkBackLink() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const returnTo = params.get('returnTo');
  if (user?.role !== 'coordinator' || !returnTo?.startsWith('/workflow-dashboard?')) return {};
  return { backTo: returnTo, backLabel: 'Back to pending work' };
}
