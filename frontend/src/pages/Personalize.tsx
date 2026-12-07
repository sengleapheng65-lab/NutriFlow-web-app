import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { getProfile, saveProfile, skipPersonalization } from "../services/profileApi";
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

const dietaryRestrictionOptions = [
  { value: "vegan", label: "Vegan", icon: "bi-leaf" },
  { value: "vegetarian", label: "Vegetarian", icon: "bi-flower1" },
  { value: "gluten", label: "Gluten", icon: "bi-dash-circle" },
  { value: "milk", label: "Milk", icon: "bi-cup-hot" },
  { value: "eggs", label: "Eggs", icon: "bi-egg" },
  { value: "peanuts", label: "Peanuts", icon: "bi-exclamation-triangle" },
  { value: "nuts", label: "Tree nuts", icon: "bi-tree" },
  { value: "soybeans", label: "Soy", icon: "bi-flower2" },
  { value: "fish", label: "Fish", icon: "bi-water" },
  { value: "crustaceans", label: "Crustaceans", icon: "bi-shield-exclamation" },
  { value: "sesame-seeds", label: "Sesame", icon: "bi-circle" },
];

function RestrictionIcon({ icon }: { icon: string }) {
  if (icon === "fish") {
    return <svg className="personalize-fish-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12c2.2-4 5.4-6 9-6 3.2 0 5.8 2 7.2 6-1.4 4-4 6-7.2 6-3.6 0-6.8-2-9-6Z" /><path d="m19 12 3-3v6l-3-3Z" /><circle cx="9.5" cy="10.2" r=".9" /></svg>;
  }
  if (icon === "crustaceans") {
    return <svg className="personalize-crab-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 9.5C5.5 8 3.5 9 2.5 11c1.8-.2 3 .5 3.8 1.7M16 9.5c2.5-1.5 4.5-.5 5.5 1.5-1.8-.2-3 .5-3.8 1.7" /><path d="M7 12.5c0-2.2 2.2-4 5-4s5 1.8 5 4v2.2c0 2-2.2 3.3-5 3.3s-5-1.3-5-3.3v-2.2Z" /><path d="M9 18v2M15 18v2M5.5 14.5 3 16M18.5 14.5 21 16M9.5 11.5h.01M14.5 11.5h.01" /></svg>;
  }
  if (icon === "nuts") {
    return <svg className="personalize-nut-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11c0-3.4 2.2-6 5-6s5 2.6 5 6c0 4.2-2.2 7-5 7s-5-2.8-5-7Z" /><path d="M8.5 8.5c1.4-1.2 3.5-1.7 5.5-.8M9 19h6M12 5V3M9.5 3h5" /></svg>;
  }
  if (icon === "peanuts") {
    return <svg className="personalize-peanut-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6.5C6.2 5.8 4.5 7.3 5 9.5c-2.1.8-2.5 3.4-.6 4.7-.8 2.2.9 4.4 3.2 4.1 1 1.9 3.8 2 4.8.1 2.1.8 4.1-.9 3.6-3 2-1 2.1-3.8.2-4.8.7-2.1-1-4.2-3.1-3.8-1-1.8-3.8-1.9-4.6-.3Z" /><path d="M8 9.5c1.5 1 1.5 2.2 0 3.2s-1.5 2.2 0 3.2M13.5 8.5c1.5 1 1.5 2.2 0 3.2s-1.5 2.2 0 3.2" /></svg>;
  }
  return <i className={`bi ${icon}`} aria-hidden="true" />;
}

function getRecommendedGoals(form: PersonalizeForm) {
  const age = Number(form.age);
  const height = Number(form.height);
  const weight = Number(form.weight);

  if (!age || !height || !weight || age < 13 || height < 50 || weight < 20) {
    return {
      calories: 2000,
      protein: 120,
      carbs: 250,
      fat: 65,
    };
  }

  // Mifflin-St Jeor estimate. When sex is not provided, use the midpoint
  // between the common male and female constants.
  const maleBmr = 10 * weight + 6.25 * height - 5 * age + 5;
  const femaleBmr = 10 * weight + 6.25 * height - 5 * age - 161;
  const bmr = form.gender === "male" ? maleBmr : form.gender === "female" ? femaleBmr : (maleBmr + femaleBmr) / 2;
  const activityMultipliers: Record<ActivityLevel, number> = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725,
    "very-active": 1.9,
  };
  const calories = Math.max(1200, Math.round((bmr * activityMultipliers[form.activityLevel]) / 50) * 50);
  const protein = Math.max(1, Math.round(weight * 1.6));
  const fat = Math.max(1, Math.round((calories * 0.25) / 9));
  const carbs = Math.max(1, Math.round((calories - protein * 4 - fat * 9) / 4));

  return { calories, protein, carbs, fat };
}

function Personalize() {
  const navigate = useNavigate();
  const [form, setForm] = useState<PersonalizeForm>(defaultForm);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [dietaryRestrictions, setDietaryRestrictions] = useState<string[]>([]);
  const [goalsCustomized, setGoalsCustomized] = useState(false);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isSkipping, setIsSkipping] = useState(false);

  useEffect(() => {
    void Promise.all([getCurrentUser(), getProfile()]).then(([user, profile]) => {
      setFullName(profile.fullName || user?.fullName || "");
      setEmail(profile.email || user?.email || "");
      setDietaryRestrictions(profile.dietaryRestrictions || []);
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

  useEffect(() => {
    if (goalsCustomized) return;
    setForm((current) => ({ ...current, ...getRecommendedGoals(current) }));
  }, [form.age, form.gender, form.height, form.weight, form.activityLevel, goalsCustomized]);

  function updateField(field: keyof PersonalizeForm, value: string | number) {
    setForm((current) => ({ ...current, [field]: value }));
    setError("");
  }

  function updateGoal(field: "calories" | "protein" | "carbs" | "fat", value: number) {
    setGoalsCustomized(true);
    updateField(field, value);
  }

  function recalculateGoals() {
    setGoalsCustomized(false);
  }

  function toggleDietaryRestriction(value: string) {
    setDietaryRestrictions((current) => current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value]);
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
        dietaryRestrictions,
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

  async function handleSkip() {
    setIsSkipping(true);
    setError("");

    try {
      const skippedProfile = await skipPersonalization();
      localStorage.setItem(getUserStorageKey("userProfile"), JSON.stringify(skippedProfile));
      window.dispatchEvent(new Event("profileUpdated"));
      navigate("/dashboard", { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not skip personalization.");
    } finally {
      setIsSkipping(false);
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

          <div className="personalize-section-heading personalize-restrictions-heading">
            <div>
              <h2><i className="bi bi-shield-check" aria-hidden="true" /> Diet & allergy warnings</h2>
              <p>Select anything you avoid. You can change this later in your Profile.</p>
            </div>
          </div>

          <div className="personalize-restrictions-grid">
            {dietaryRestrictionOptions.map((option) => (
              <label className={`personalize-restriction${dietaryRestrictions.includes(option.value) ? " selected" : ""}`} key={option.value}>
                <input
                  type="checkbox"
                  checked={dietaryRestrictions.includes(option.value)}
                  onChange={() => toggleDietaryRestriction(option.value)}
                />
                <RestrictionIcon icon={option.icon} />
                <span>{option.label}</span>
                <i className="bi bi-check-circle-fill personalize-restriction-check" aria-hidden="true" />
              </label>
            ))}
          </div>

          <div className="personalize-section-heading">
            <h2>Daily targets</h2>
            <button type="button" className="personalize-recalculate" onClick={recalculateGoals}>Use recommended goals</button>
          </div>

          <div className="personalize-goal-grid">
            <label>Calories<input type="number" min="1" value={form.calories} onChange={(event) => updateGoal("calories", Number(event.target.value))} /><small>kcal · estimated starting point</small></label>
            <label>Protein<input type="number" min="1" value={form.protein} onChange={(event) => updateGoal("protein", Number(event.target.value))} /><small>grams</small></label>
            <label>Carbs<input type="number" min="1" value={form.carbs} onChange={(event) => updateGoal("carbs", Number(event.target.value))} /><small>grams</small></label>
            <label>Fat<input type="number" min="1" value={form.fat} onChange={(event) => updateGoal("fat", Number(event.target.value))} /><small>grams</small></label>
          </div>

          {error && <div className="alert alert-danger" role="alert">{error}</div>}

          <div className="personalize-actions">
            <button type="button" className="personalize-skip" onClick={() => void handleSkip()} disabled={isSaving || isSkipping}>{isSkipping ? "Skipping…" : "Skip for now"}</button>
            <button type="submit" className="personalize-submit" disabled={isSaving || isSkipping}>{isSaving ? "Saving…" : "Continue to dashboard"}<i className="bi bi-arrow-right" aria-hidden="true" /></button>
          </div>
        </form>
      </section>
    </main>
  );
}

export default Personalize;
