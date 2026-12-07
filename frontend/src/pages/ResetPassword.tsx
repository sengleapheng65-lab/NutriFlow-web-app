import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { resetPassword } from "../services/authApi";
import "../styles/Auth.css";

/** Accepts a reset token from the URL and submits the user's replacement password. */
function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirm) { setError("Passwords do not match."); return; }
    const token = params.get("token");
    if (!token) { setError("This reset link is invalid."); return; }
    void resetPassword(token, password).then(() => navigate("/login")).catch((requestError: Error) => setError(requestError.message));
  }

  return (
    <main className="login-page"><div className="login-box"><section className="login-form">
      <div className="login-logo"><Link to="/"><img src="/NutriFlow.png" alt="NutriFlow logo" /></Link></div>
      <h1>Reset password</h1><p className="text-muted">Choose a new password with at least 8 characters.</p>
      <form onSubmit={submit}>
        <div className="input-group mb-3">
          <input className="form-control" type={showPassword ? "text" : "password"} placeholder="New password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
          <button className="btn btn-outline-secondary" type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Hide new password" : "Show new password"}>
            <i className={showPassword ? "bi bi-eye-slash" : "bi bi-eye"} aria-hidden="true" />
          </button>
        </div>
        <div className="input-group mb-3">
          <input className="form-control" type={showConfirm ? "text" : "password"} placeholder="Confirm new password" minLength={8} value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
          <button className="btn btn-outline-secondary" type="button" onClick={() => setShowConfirm((current) => !current)} aria-label={showConfirm ? "Hide confirmed password" : "Show confirmed password"}>
            <i className={showConfirm ? "bi bi-eye-slash" : "bi bi-eye"} aria-hidden="true" />
          </button>
        </div>
        {error && <div className="alert alert-danger py-2">{error}</div>}
        <button className="btn login-button w-100" type="submit">Reset password</button>
      </form>
    </section><aside className="login-image" /></div></main>
  );
}

export default ResetPassword;
