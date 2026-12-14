import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export function getDefaultRoute(hasAction) {
  if (hasAction('VIEW_OVERALL_DASHBOARD')) return '/dashboard';
  if (hasAction('VIEW_ENGINEER_DASHBOARD')) return '/workbench';
  if (hasAction('CREATE_TICKET') || hasAction('UPDATE_OWN_TICKET') || hasAction('UPDATE_ANY_TICKET')) {
    return '/entry';
  }
  if (hasAction('VIEW_SOURCE_DATA')) return '/data';
  if (
    hasAction('MANAGE_ALL_USERS_RBAC') ||
    hasAction('MANAGE_ENGINEERS') ||
    hasAction('CONFIGURE_GUEST_ACCESS')
  ) {
    return '/management';
  }
  return '/login';
}

export function ProtectedRoute({ children, allowedRoles, requiredAction, anyOf }) {
  const { user, loading, hasAction } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-4 border-[#141414] border-t-transparent animate-spin" />
          <p className="text-sm font-medium text-[#57534E]">Verifying session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  let allowed = true;
  if (requiredAction) {
    allowed = hasAction(requiredAction);
  } else if (Array.isArray(anyOf) && anyOf.length > 0) {
    allowed = anyOf.some((act) => hasAction(act));
  } else if (allowedRoles && !allowedRoles.includes(user.role)) {
    allowed = false;
  }

  if (!allowed) {
    const fallback = getDefaultRoute(hasAction);
    if (fallback === location.pathname) return null;
    return <Navigate to={fallback} replace />;
  }

  return children;
}
