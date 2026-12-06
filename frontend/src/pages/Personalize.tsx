import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { getProfile, saveProfile } from "../services/profileApi";
import { getCurrentUser } from "../services/authApi";
import { getUserStorageKey } from "../services/userStorage";
import "../styles/Personalize.css";

type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very-active";

type PersonalizeForm = {
  age: string;
  gender: "" | "male" | "female" | "non-binary" | "prefer-not";
  height: string;
  weight: string;
  activityLevel: ActivityLevel;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};

const defaultForm: PersonalizeForm = {
  age: "",
  gender: "",
  height: "",
  weight: "",
  activityLevel: "moderate",
  calories: 2000,
  protein: 120,
  carbs: 250,
  fat: 65,
};

function Personalize() {
  const navigate = useNavigate();
  const [form, setForm] = useState<PersonalizeForm>(defaultForm);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    void Promise.all([getCurrentUser(), getProfile()]).then(([user, profile]) => {
      setFullName(profile.fullName || user?.fullName || "");
      setEmail(profile.email || user?.email || "");
      setForm((current) => ({
        ...current,
        age: profile.age || "",
        gender: profile.gender || "",
        height: profile.height || "",
        weight: profile.weight || "",
        activityLevel: profile.activityLevel || "moderate",
      }));
    }).catch(() => {
      setError("We could not load your account details. You can still complete the basics below.");
    });
  }, []);

  function updateField(field: keyof PersonalizeForm, value: string | number) {
    setForm((current) => ({ ...current, [field]: value }));
    setError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setError("");

    try {
      const savedProfile = await saveProfile({
        fullName,
        email,
        bio: "",
        age: form.age,
        gender: form.gender,
        height: form.height,
        weight: form.weight,
        activityLevel: form.activityLevel,
        photo: "",
      });
      localStorage.setItem(getUserStorageKey("userProfile"), JSON.stringify(savedProfile));
      localStorage.setItem(getUserStorageKey("nutritionGoals"), JSON.stringify({
        calories: form.calories,
        protein: form.protein,
        carbs: form.carbs,
        fat: form.fat,
      }));
      window.dispatchEvent(new Event("profileUpdated"));
      navigate("/dashboard", { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not save your personalization.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <main className="personalize-page">
      <section className="personalize-card">
        <div className="personalize-intro">
          <img src="/NutriFlow.png" alt="NutriFlow logo" />
          <p className="personalize-eyebrow">MAKE IT YOURS</p>
          <h1>Personalize your plan</h1>
          <p>Tell us a little about yourself so your dashboard starts with goals that fit you.</p>
          <div className="personalize-benefits">
            <span><i className="bi bi-person-check" aria-hidden="true" /> Personal profile</span>
            <span><i className="bi bi-bullseye" aria-hidden="true" /> Daily targets</span>
            <span><i className="bi bi-shield-check" aria-hidden="true" /> Change anytime</span>
          </div>
        </div>

        <form className="personalize-form" onSubmit={handleSubmit}>
          <div className="personalize-section-heading">
            <h2>About you</h2>
            <span>Optional</span>
          </div>

          <div className="personalize-grid">
            <label>Age<input type="number" min="13" max="120" value={form.age} onChange={(event) => updateField("age", event.target.value)} placeholder="28" /></label>
            <label>Gender<select value={form.gender} onChange={(event) => updateField("gender", event.target.value)} aria-label="Gender"><option value="">Select gender</option><option value="female">Female</option><option value="male">Male</option><option value="non-binary">Non-binary</option><option value="prefer-not">Prefer not to say</option></select></label>
            <label>Height (cm)<input type="number" min="50" max="250" value={form.height} onChange={(event) => updateField("height", event.target.value)} placeholder="170" /></label>
            <label>Weight (kg)<input type="number" min="20" max="300" value={form.weight} onChange={(event) => updateField("weight", event.target.value)} placeholder="70" /></label>
            <label className="personalize-full-field">Activity level<select value={form.activityLevel} onChange={(event) => updateField("activityLevel", event.target.value)}><option value="sedentary">Sedentary</option><option value="light">Lightly active</option><option value="moderate">Moderately active</option><option value="active">Very active</option><option value="very-active">Extra active</option></select></label>
          </div>

          <div className="personalize-section-heading">
            <h2>Daily targets</h2>
            <span>You can adjust these later</span>
          </div>

          <div className="personalize-goal-grid">
            <label>Calories<input type="number" min="1" value={form.calories} onChange={(event) => updateField("calories", Number(event.target.value))} /><small>kcal</small></label>
            <label>Protein<input type="number" min="1" value={form.protein} onChange={(event) => updateField("protein", Number(event.target.value))} /><small>grams</small></label>
            <label>Carbs<input type="number" min="1" value={form.carbs} onChange={(event) => updateField("carbs", Number(event.target.value))} /><small>grams</small></label>
            <label>Fat<input type="number" min="1" value={form.fat} onChange={(event) => updateField("fat", Number(event.target.value))} /><small>grams</small></label>
          </div>

          {error && <div className="alert alert-danger" role="alert">{error}</div>}

          <div className="personalize-actions">
            <button type="button" className="personalize-skip" onClick={() => navigate("/dashboard", { replace: true })}>Skip for now</button>
            <button type="submit" className="personalize-submit" disabled={isSaving}>{isSaving ? "Saving…" : "Continue to dashboard"}<i className="bi bi-arrow-right" aria-hidden="true" /></button>
          </div>
        </form>
      </section>
    </main>
  );
}

export default Personalize;
