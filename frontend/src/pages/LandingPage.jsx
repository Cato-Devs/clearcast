import { Link, Navigate } from "react-router";
import { useApp } from "../AppContext.jsx";
import AuthDialog from "../AuthDialog.jsx";

/** The first page visitors see: log in or sign up. Logged-in users go straight to the map. */
export default function LandingPage() {
  const { auth, weather, authMode, setAuthMode } = useApp();

  if (auth.user) return <Navigate to="/map" replace />;
  // A saved login is being restored: wait instead of flashing the landing page
  if (auth.token && !auth.sessionEnded) return <p className="hint landing-wait">Loading…</p>;

  return (
    <div className="landing">
      <section className="landing-card" aria-labelledby="landing-title">
        <svg className="landing-icon" width="72" height="72" viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="17" cy="17" r="8" fill="#f6b73c" />
          <path d="M15 38h20a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0 1 18z" fill="#e8eef6" stroke="#7d8da1" strokeWidth="1.5" />
        </svg>
        <h1 id="landing-title" className="landing-title">
          ClearCast
        </h1>
        <p className="landing-tagline">Weather risk prediction and early warnings for Nairobi and Kenyan towns.</p>

        {auth.sessionEnded && (
          <p className="notice" role="status">
            Your login has expired. Log in again to use your account.
          </p>
        )}

        <div className="landing-actions">
          <button type="button" className="button primary landing-button" onClick={() => setAuthMode("login")}>
            Log in
          </button>
          <button type="button" className="button landing-button" onClick={() => setAuthMode("register")}>
            Sign up
          </button>
        </div>

        <Link className="link small landing-guest" to="/map">
          Continue without an account →
        </Link>
      </section>

      {authMode && (
        <AuthDialog
          mode={authMode}
          onModeChange={setAuthMode}
          onClose={() => setAuthMode(null)}
          auth={auth}
          nairobiNames={weather.nairobiNames}
          townNames={weather.townNames}
        />
      )}
    </div>
  );
}
