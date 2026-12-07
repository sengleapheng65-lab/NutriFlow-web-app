import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";

import "../styles/Profile.css";
import { getUserStorageKey } from "../services/userStorage";
import { getProfile, saveProfile } from "../services/profileApi";

type Gender = "" | "male" | "female" | "non-binary" | "prefer-not";

type ActivityLevel =
  | "sedentary"
  | "light"
  | "moderate"
  | "active"
  | "very-active";

export type UserProfile = {
  fullName: string;
  email: string;
  bio: string;
  age: string;
  gender: Gender;
  height: string;
  weight: string;
  activityLevel: ActivityLevel;
  photo: string;
  dietaryRestrictions: string[];
};

const defaultProfile: UserProfile = {
  fullName: "",
  email: "",
  bio: "",
  age: "",
  gender: "",
  height: "",
  weight: "",
  activityLevel: "moderate",
  photo: "",
  dietaryRestrictions: [],
};

const restrictionOptions = [
  { value: "vegan", label: "Vegan", icon: "bi-leaf", group: "Diet preferences" },
  { value: "vegetarian", label: "Vegetarian", icon: "bi-flower1", group: "Diet preferences" },
  { value: "gluten", label: "Gluten", icon: "bi-dash-circle", group: "Allergens to avoid" },
  { value: "milk", label: "Milk", icon: "bi-cup-hot", group: "Allergens to avoid" },
  { value: "eggs", label: "Eggs", icon: "bi-egg", group: "Allergens to avoid" },
  { value: "peanuts", label: "Peanuts", icon: "peanuts", group: "Allergens to avoid" },
  { value: "nuts", label: "Tree nuts", icon: "nuts", group: "Allergens to avoid" },
  { value: "soybeans", label: "Soy", icon: "bi-flower2", group: "Allergens to avoid" },
  { value: "fish", label: "Fish", icon: "fish", group: "Allergens to avoid" },
  { value: "crustaceans", label: "Crustaceans", icon: "crustaceans", group: "Allergens to avoid" },
  { value: "sesame-seeds", label: "Sesame", icon: "bi-circle", group: "Allergens to avoid" },
];

// Load a previously saved profile
function loadProfile(): UserProfile {
  try {
    const savedProfile = localStorage.getItem(getUserStorageKey("userProfile"));

    if (!savedProfile) {
      return defaultProfile;
    }

    return {
      ...defaultProfile,
      ...JSON.parse(savedProfile),
    };
  } catch {
    return defaultProfile;
  }
}

// Return the activity multiplier used for TDEE
function getActivityMultiplier(activityLevel: ActivityLevel): number {
  switch (activityLevel) {
    case "sedentary":
      return 1.2;

    case "light":
      return 1.375;

    case "active":
      return 1.725;

    case "very-active":
      return 1.9;

    case "moderate":
    default:
      return 1.55;
  }
}

// Return the BMI weight category
function getBmiCategory(bmi: number | null): string {
  if (bmi === null) {
    return "Enter height and weight";
  }

  if (bmi < 18.5) {
    return "Below normal range";
  }

  if (bmi < 25) {
    return "Normal range";
  }

  if (bmi < 30) {
    return "Above normal range";
  }

  return "High range";
}

function Profile() {
  // Load the saved profile when the page opens
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());

  useEffect(() => {
    void getProfile()
      .then((remoteProfile) => {
        setProfile({ ...defaultProfile, ...remoteProfile });
        localStorage.setItem(getUserStorageKey("userProfile"), JSON.stringify(remoteProfile));
      })
      .catch(() => {
        // Keep the cached profile if the API is temporarily unavailable.
      });
  }, []);

  // Track page messages
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Convert number fields from strings
  const age = Number(profile.age);
  const height = Number(profile.height);
  const weight = Number(profile.weight);

  // Calculate BMI
  const bmi =
    height > 0 && weight > 0 ? weight / Math.pow(height / 100, 2) : null;

  // Calculate BMR using the Mifflin-St Jeor equation
  let bmr: number | null = null;

  if (
    age > 0 &&
    height > 0 &&
    weight > 0 &&
    (profile.gender === "male" || profile.gender === "female")
  ) {
    bmr =
      profile.gender === "male"
        ? 10 * weight + 6.25 * height - 5 * age + 5
        : 10 * weight + 6.25 * height - 5 * age - 161;
  }

  // Calculate estimated daily energy expenditure
  const tdee =
    bmr !== null ? bmr * getActivityMultiplier(profile.activityLevel) : null;

  // Update one profile field
  function updateProfile(field: keyof UserProfile, value: string) {
    setProfile((currentProfile) => ({
      ...currentProfile,
      [field]: value,
    }));

    setMessage("");
  }

  function toggleRestriction(value: string) {
    setProfile((currentProfile) => {
      const restrictions = currentProfile.dietaryRestrictions.includes(value)
        ? currentProfile.dietaryRestrictions.filter((item) => item !== value)
        : [...currentProfile.dietaryRestrictions, value];
      return { ...currentProfile, dietaryRestrictions: restrictions };
    });
    setMessage("");
  }

  // Upload a profile picture
  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    // Keep the file small enough for localStorage
    if (file.size > 2 * 1024 * 1024) {
      setError("The profile image must be smaller than 2 MB.");
      return;
    }

    if (!file.type.startsWith("image/")) {
      setError("Please select a JPG or PNG image.");
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result !== "string") {
        return;
      }

      setProfile((currentProfile) => ({
        ...currentProfile,
        photo: reader.result as string,
      }));

      setError("");
      setMessage("");
    };

    reader.readAsDataURL(file);
  }

  // Save the profile
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      void saveProfile(profile)
        .then((savedProfile) => {
          setProfile({ ...defaultProfile, ...savedProfile });
          localStorage.setItem(getUserStorageKey("userProfile"), JSON.stringify(savedProfile));
          window.dispatchEvent(new Event("profileUpdated"));
          setError("");
          setMessage("Your profile was saved.");
        })
        .catch((requestError: Error) => {
          setMessage("");
          setError(requestError.message);
        });
    } catch {
      setMessage("");
      setError(
        "Could not save your profile. Try using a smaller profile image.",
      );
    }
  }

  // Remove the current profile picture
  function removePhoto() {
    setProfile((currentProfile) => ({
      ...currentProfile,
      photo: "",
    }));

    setMessage("");
  }

  return (
    <main className="profile-main">
      {/* Page heading */}
      <header className="profile-header">
        <div>
          <p className="profile-label">DAILY NUTRITION</p>

          <h1>Your profile</h1>

          <p>Keep your personal and health information up to date.</p>
        </div>

        <div className="profile-header-icon">
          <i className="bi bi-person" aria-hidden="true" />
        </div>
      </header>

      {/* Status messages */}
      {message && (
        <div className="profile-message profile-success" role="status">
          <i className="bi bi-check-circle-fill" aria-hidden="true" />

          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="profile-message profile-error" role="alert">
          <i className="bi bi-exclamation-circle-fill" aria-hidden="true" />

          <span>{error}</span>
        </div>
      )}

      {/* Health calculations */}
      <section className="profile-stat-grid">
        {/* BMI */}
        <article className="profile-stat bmi-stat">
          <div>
            <span>BMI</span>

            <strong>{bmi !== null ? bmi.toFixed(1) : "—"}</strong>

            <small>{getBmiCategory(bmi)}</small>
          </div>

          <i className="bi bi-heart-pulse" aria-hidden="true" />
        </article>

        {/* BMR */}
        <article className="profile-stat bmr-stat">
          <div>
            <span>BMR</span>

            <strong>{bmr !== null ? Math.round(bmr) : "—"}</strong>

            <small>Estimated calories per day</small>
          </div>

          <i className="bi bi-fire" aria-hidden="true" />
        </article>

        {/* TDEE */}
        <article className="profile-stat tdee-stat">
          <div>
            <span>TDEE</span>

            <strong>{tdee !== null ? Math.round(tdee) : "—"}</strong>

            <small>Estimated daily calorie needs</small>
          </div>

          <i className="bi bi-lightning-charge" aria-hidden="true" />
        </article>
      </section>

      {/* Profile form */}
      <form className="profile-card" onSubmit={handleSubmit}>
        {/* Profile picture */}
        <section className="profile-photo-section">
          <div className="profile-photo">
            {profile.photo ? (
              <img
                src={profile.photo}
                alt={`${profile.fullName || "User"} profile`}
              />
            ) : (
              <i className="bi bi-person" aria-hidden="true" />
            )}
          </div>

          <div className="profile-preview-copy">
            <span>Live preview</span>
            <strong>{profile.fullName || "Your profile"}</strong>
            <small>{profile.email || "Add your email address"}</small>
          </div>

          <div className="profile-photo-actions">
            <label className="profile-upload-button">
              <i className="bi bi-camera" aria-hidden="true" />
              Upload Photo
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={handlePhotoChange}
              />
            </label>

            {profile.photo && (
              <button
                className="profile-remove-photo"
                type="button"
                onClick={removePhoto}
              >
                Remove
              </button>
            )}
          </div>

          <small>JPG or PNG. Maximum size: 2 MB.</small>
        </section>

        {/* Personal information */}
        <section className="profile-form-section">
          <div className="profile-section-heading">
            <i className="bi bi-person" aria-hidden="true" />

            <h2>Personal Details</h2>
          </div>

          <div className="profile-form-grid">
            {/* Full name */}
            <div className="profile-field">
              <label htmlFor="profileName">Full name</label>

              <input
                id="profileName"
                type="text"
                value={profile.fullName}
                onChange={(event) =>
                  updateProfile("fullName", event.target.value)
                }
                placeholder="Enter your full name"
                autoComplete="name"
                required
              />
            </div>

            {/* Email */}
            <div className="profile-field">
              <label htmlFor="profileEmail">Email address</label>

              <input
                id="profileEmail"
                type="email"
                value={profile.email}
                onChange={(event) => updateProfile("email", event.target.value)}
                placeholder="name@example.com"
                autoComplete="email"
                required
              />
            </div>

            {/* Biography */}
            <div className="profile-field profile-full-field">
              <label htmlFor="profileBio">Bio (optional)</label>

              <textarea
                id="profileBio"
                value={profile.bio}
                onChange={(event) => updateProfile("bio", event.target.value)}
                placeholder="Tell us a little about yourself..."
                rows={4}
              />
            </div>

            {/* Age */}
            <div className="profile-field">
              <label htmlFor="profileAge">Age</label>

              <input
                id="profileAge"
                type="number"
                min="13"
                max="120"
                value={profile.age}
                onChange={(event) => updateProfile("age", event.target.value)}
                placeholder="Enter your age"
                required
              />
            </div>

            {/* Gender */}
            <div className="profile-field">
              <label htmlFor="profileGender">Gender</label>

              <select
                id="profileGender"
                value={profile.gender}
                onChange={(event) =>
                  updateProfile("gender", event.target.value)
                }
                required
              >
                <option value="">Select gender</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="non-binary">Non-binary</option>
                <option value="prefer-not">Prefer not to say</option>
              </select>
            </div>

            {/* Height */}
            <div className="profile-field">
              <label htmlFor="profileHeight">Height (cm)</label>

              <input
                id="profileHeight"
                type="number"
                min="50"
                max="260"
                step="0.1"
                value={profile.height}
                onChange={(event) =>
                  updateProfile("height", event.target.value)
                }
                placeholder="For example, 172"
                required
              />
            </div>

            {/* Weight */}
            <div className="profile-field">
              <label htmlFor="profileWeight">Weight (kg)</label>

              <input
                id="profileWeight"
                type="number"
                min="20"
                max="500"
                step="0.1"
                value={profile.weight}
                onChange={(event) =>
                  updateProfile("weight", event.target.value)
                }
                placeholder="For example, 68"
                required
              />
            </div>

            {/* Activity level */}
            <div className="profile-field profile-full-field">
              <label htmlFor="activityLevel">Activity level</label>

              <select
                id="activityLevel"
                value={profile.activityLevel}
                onChange={(event) =>
                  updateProfile("activityLevel", event.target.value)
                }
              >
                <option value="sedentary">
                  Sedentary — little or no exercise
                </option>

                <option value="light">
                  Light — exercise 1–3 days per week
                </option>

                <option value="moderate">
                  Moderate — exercise 3–5 days per week
                </option>

                <option value="active">
                  Active — exercise 6–7 days per week
                </option>

                <option value="very-active">
                  Very active — intense daily exercise
                </option>
              </select>

              <small>
                Activity level affects the estimated TDEE calculation.
              </small>
            </div>
          </div>
        </section>

        {/* Dietary and allergy preferences */}
        <section className="profile-form-section profile-restrictions-section">
          <div className="profile-section-heading">
            <i className="bi bi-shield-check" aria-hidden="true" />
            <div>
              <h2>Diet & allergy warnings</h2>
              <p>Select anything you avoid. Barcode scans will warn you when a product may conflict.</p>
            </div>
          </div>

          <div className="restriction-groups">
            {["Diet preferences", "Allergens to avoid"].map((group) => (
              <div className="restriction-group" key={group}>
                <h3>{group}</h3>
                <div className="restriction-grid">
                  {restrictionOptions.filter((option) => option.group === group).map((option) => {
                    const selected = profile.dietaryRestrictions.includes(option.value);
                    return (
                      <label className={`restriction-option${selected ? " selected" : ""}`} key={option.value}>
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleRestriction(option.value)}
                        />
                        {option.icon === "fish" ? (
                          <svg className="restriction-fish-icon" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M3 12c2.2-4 5.4-6 9-6 3.2 0 5.8 2 7.2 6-1.4 4-4 6-7.2 6-3.6 0-6.8-2-9-6Z" />
                            <path d="m19 12 3-3v6l-3-3Z" />
                            <circle cx="9.5" cy="10.2" r=".9" />
                          </svg>
                        ) : option.icon === "crustaceans" ? (
                          <svg className="restriction-crab-icon" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M8 9.5C5.5 8 3.5 9 2.5 11c1.8-.2 3 .5 3.8 1.7M16 9.5c2.5-1.5 4.5-.5 5.5 1.5-1.8-.2-3 .5-3.8 1.7" />
                            <path d="M7 12.5c0-2.2 2.2-4 5-4s5 1.8 5 4v2.2c0 2-2.2 3.3-5 3.3s-5-1.3-5-3.3v-2.2Z" />
                            <path d="M9 18v2M15 18v2M5.5 14.5 3 16M18.5 14.5 21 16M9.5 11.5h.01M14.5 11.5h.01" />
                          </svg>
                        ) : option.icon === "nuts" ? (
                          <svg className="restriction-nut-icon" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M7 11c0-3.4 2.2-6 5-6s5 2.6 5 6c0 4.2-2.2 7-5 7s-5-2.8-5-7Z" />
                            <path d="M8.5 8.5c1.4-1.2 3.5-1.7 5.5-.8M9 19h6M12 5V3M9.5 3h5" />
                          </svg>
                        ) : option.icon === "peanuts" ? (
                          <svg className="restriction-peanut-icon" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M8.5 6.5C6.2 5.8 4.5 7.3 5 9.5c-2.1.8-2.5 3.4-.6 4.7-.8 2.2.9 4.4 3.2 4.1 1 1.9 3.8 2 4.8.1 2.1.8 4.1-.9 3.6-3 2-1 2.1-3.8.2-4.8.7-2.1-1-4.2-3.1-3.8-1-1.8-3.8-1.9-4.6-.3Z" />
                            <path d="M8 9.5c1.5 1 1.5 2.2 0 3.2s-1.5 2.2 0 3.2M13.5 8.5c1.5 1 1.5 2.2 0 3.2s-1.5 2.2 0 3.2" />
                          </svg>
                        ) : (
                          <i className={`bi ${option.icon}`} aria-hidden="true" />
                        )}
                        <span>{option.label}</span>
                        <i className="bi bi-check-circle-fill restriction-check" aria-hidden="true" />
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <small className="restriction-note">Warnings are based on product data and should not replace checking the package label.</small>
        </section>

        {/* Form buttons */}
        <div className="profile-actions">
          <button
            className="profile-reset-button"
            type="button"
            onClick={() => {
              setProfile(defaultProfile);
              setMessage("");
              setError("");
            }}
          >
            Reset
          </button>

          <button className="profile-save-button" type="submit">
            <i className="bi bi-check-lg" aria-hidden="true" />
            Save Profile
          </button>
        </div>
      </form>

      {/* Health calculation note */}
      <p className="profile-disclaimer">
        BMI, BMR, and TDEE are general estimates and are not medical advice.
      </p>
    </main>
  );
}

export default Profile;
