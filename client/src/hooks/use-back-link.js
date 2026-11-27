import { useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/auth-context.jsx';
import { backLabelFor, safeBackUrl, withBack } from '../utils/page-trail.js';

// One level up: the page the user opened this one from (`back` in the URL), otherwise the
// page's usual parent
export function useBackLink(fallbackTo, fallbackLabel) {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const back = safeBackUrl(params.get('back'));
  if (!back) return { backTo: fallbackTo, backLabel: fallbackLabel };
  return { backTo: back, backLabel: backLabelFor(back, user, fallbackLabel) };
}

// Adds the current page as `back` to a link that opens a deeper page
export function useLinkFromHere() {
  const location = useLocation();
  const here = `${location.pathname}${location.search}`;
  return (path) => withBack(path, here);
}
