import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { deleteMeal as deleteMealFromApi, getMeals } from "../services/mealApi";
import { changePassword, setPassword } from "../services/authApi";
import { getUserStorageKey } from "../services/userStorage";
import { clearAllMealPlanEntries } from "../services/mealPlanApi";

import "../styles/Settings.css";

function Settings({ hasPassword }: { hasPassword: boolean }) {
  // Load the saved nutrition-tip preference
  const [showTips, setShowTips] = useState(() => {
    return localStorage.getItem(getUserStorageKey("showNutritionTips")) !== "false";
  });

  // Track status messages and backend requests
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isClearing, setIsClearing] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Save application preferences
  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    localStorage.setItem(getUserStorageKey("showNutritionTips"), String(showTips));

    // Remove the old measurement setting because it is no longer used
    localStorage.removeItem("measurementUnit");

    setError("");
    setMessage("Your application preferences were saved.");
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Your new password must be at least 8 characters.");
      return;
    }
    try {
      setIsChangingPassword(true);
      setMessage("");
      setError("");
      if (hasPassword) {
        await changePassword(currentPassword, newPassword);
      } else {
        await setPassword(newPassword);
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage("Your password was changed successfully.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not change your password.");
    } finally {
      setIsChangingPassword(false);
    }
  }

  // Delete all meals from the Spring Boot backend
  async function clearMealHistory() {
    const confirmed = window.confirm(
      "Are you sure you want to delete all meal history? This cannot be undone.",
    );

    if (!confirmed) {
      return;
    }

    try {
      setIsClearing(true);
      setMessage("");
      setError("");

      // Meal Planner entries are stored separately from saved meal history.
      await clearAllMealPlanEntries();

      // Load every meal from the backend
      const meals = await getMeals();

      // Delete the meals one at a time
      for (const meal of meals) {
        await deleteMealFromApi(meal.id);
      }

      // Remove meals saved by an older frontend version
      localStorage.removeItem("meals");

      setMessage("Your meal history was cleared.");
    } catch (requestError) {
      console.error(requestError);

      setError(
        "Could not clear your meal history. Make sure the backend is running.",
      );
    } finally {
      setIsClearing(false);
    }
  }

  return (
    <main className="settings-main">
      {/* Page heading */}
      <header className="settings-header">
        <div>
          <p className="settings-label">DAILY NUTRITION</p>

          <h1>App settings</h1>

          <p>Shape your NutriFlow experience.</p>
        </div>

        <div className="settings-header-icon">
          <i className="bi bi-gear" aria-hidden="true" />
        </div>
      </header>

      {/* Display a success message */}
      {message && (
        <div className="settings-message settings-success" role="status">
          <i className="bi bi-check-circle-fill" aria-hidden="true" />

          <span>{message}</span>
        </div>
      )}

      {/* Display an error message */}
      {error && (
        <div className="settings-message settings-error" role="alert">
          <i className="bi bi-exclamation-circle-fill" aria-hidden="true" />

          <span>{error}</span>
        </div>
      )}

      <div className="settings-content">
        <div className="settings-sections">
          {/* Application preferences */}
          <form className="settings-card" onSubmit={handleSave}>
            <div className="settings-card-heading">
              <div className="settings-card-icon preference-icon">
                <i className="bi bi-sliders" aria-hidden="true" />
              </div>

              <div>
                <h2>Application Preferences</h2>

                <p>Control helpful information displayed by NutriFlow.</p>
              </div>
            </div>

            {/* Nutrition-tip preference */}
            <div className="settings-row">
              <div>
                <span className="settings-row-label">Show nutrition tips</span>

                <p>
                  Display helpful nutrition suggestions throughout the
                  application.
                </p>
              </div>

              <label className="settings-switch">
                <input
                  type="checkbox"
                  checked={showTips}
                  onChange={(event) => {
                    setShowTips(event.target.checked);
                    setMessage("");
                  }}
                  aria-label="Show nutrition tips"
                />

                <span className="settings-switch-slider" />
              </label>
            </div>

            {/* Save preference */}
            <div className="settings-save-area">
              <button className="settings-save-button" type="submit">
                <i className="bi bi-check-lg" aria-hidden="true" />
                Save Preferences
              </button>
            </div>
          </form>

          {/* Account security */}
          <form className="settings-card" onSubmit={(event) => void handleChangePassword(event)}>
            <div className="settings-card-heading">
              <div className="settings-card-icon security-icon">
                <i className="bi bi-shield-lock" aria-hidden="true" />
              </div>
              <div>
                <h2>Account Security</h2>
                <p>{hasPassword ? "Change the password used to sign in." : "Create a NutriFlow password for email sign-in."}</p>
              </div>
            </div>

            <div className="settings-password-grid">
              {hasPassword && <label>Current password<div className="settings-password-input"><input type={showCurrentPassword ? "text" : "password"} autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /><button type="button" onClick={() => setShowCurrentPassword((visible) => !visible)} aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}><i className={showCurrentPassword ? "bi bi-eye-slash" : "bi bi-eye"} aria-hidden="true" /></button></div></label>}
              <label>New password<div className="settings-password-input"><input type={showNewPassword ? "text" : "password"} autoComplete="new-password" minLength={8} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required /><button type="button" onClick={() => setShowNewPassword((visible) => !visible)} aria-label={showNewPassword ? "Hide new password" : "Show new password"}><i className={showNewPassword ? "bi bi-eye-slash" : "bi bi-eye"} aria-hidden="true" /></button></div></label>
              <label>Confirm new password<div className="settings-password-input"><input type={showConfirmPassword ? "text" : "password"} autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required /><button type="button" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? "Hide confirmation password" : "Show confirmation password"}><i className={showConfirmPassword ? "bi bi-eye-slash" : "bi bi-eye"} aria-hidden="true" /></button></div></label>
            </div>

            <div className="settings-save-area">
              <button className="settings-save-button" type="submit" disabled={isChangingPassword}>
                <i className="bi bi-key" aria-hidden="true" />
                {isChangingPassword ? "Saving..." : hasPassword ? "Change Password" : "Create Password"}
              </button>
            </div>
          </form>

          {/* Data and account */}
          <section className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-card-icon data-icon">
                <i className="bi bi-database" aria-hidden="true" />
              </div>

              <div>
                <h2>Data and Account</h2>

                <p>Manage your meal records and application access.</p>
              </div>
            </div>

            {/* Clear meal history */}
            <div className="settings-danger-row">
              <div>
                <strong>Clear meal history</strong>

                <p>Permanently delete every meal you have logged.</p>
              </div>

              <button
                className="settings-clear-button"
                type="button"
                onClick={() => void clearMealHistory()}
                disabled={isClearing}
              >
                {isClearing ? (
                  <>
                    <span
                      className="spinner-border spinner-border-sm"
                      aria-hidden="true"
                    />
                    Clearing...
                  </>
                ) : (
                  <>
                    <i className="bi bi-trash3" aria-hidden="true" />
                    Clear History
                  </>
                )}
              </button>
            </div>

            {/* Sign out */}
            <div className="settings-danger-row">
              <div>
                <strong>Sign out</strong>

                <p>Return to the NutriFlow login page.</p>
              </div>

              <Link className="settings-signout-button" to="/login">
                <i className="bi bi-box-arrow-left" aria-hidden="true" />
                Sign Out
              </Link>
            </div>
          </section>
        </div>

        {/* Settings information */}
        <aside className="settings-information">
          <div className="settings-information-icon">
            <i className="bi bi-shield-check" aria-hidden="true" />
          </div>

          <h2>Your Preferences</h2>

          <p>Your application preferences are stored in this browser.</p>

          <p>
            Your meal history is loaded from the NutriFlow Spring Boot backend.
          </p>
        </aside>
      </div>
    </main>
  );
}

export default Settings;
