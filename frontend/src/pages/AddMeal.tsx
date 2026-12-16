import {
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import { getUserStorageKey } from "../services/userStorage";
import { useBarcodeScanner } from "../hooks/useBarcodeScanner";
import { useCameraCapture } from "../hooks/useCameraCapture";
import {
  createConciseMealName,
  createPhotoWarnings,
  formatNutritionValue,
  readPhotoForStorage,
} from "../utils/mealPhoto";

import {
  analyzeMealPhoto,
  analyzeNutritionLabel,
  createMeal,
  getFoodByBarcode,
} from "../services/mealApi";
import MacroIcon from "../components/MacroIcon";
import MealBowlIcon from "../components/MealBowlIcon";

import "../styles/AddMeal.css";

type CaptureMode = "meal" | "label" | "barcode";

function AddMeal() {
  const [showTips] = useState(() => localStorage.getItem(getUserStorageKey("showNutritionTips")) !== "false");

  const navigate = useNavigate();

  // Store the form values
  const [name, setName] = useState("");
  const [calories, setCalories] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fat, setFat] = useState("");
  const [mealPhoto, setMealPhoto] = useState("");
  const [visionPhoto, setVisionPhoto] = useState("");
  const [photoChooserOpen, setPhotoChooserOpen] = useState(false);
  const [mealCameraPurpose, setMealCameraPurpose] = useState<"analyze" | "attach">("analyze");
  const mealCameraPurposeRef = useRef<"analyze" | "attach">("analyze");
  const [barcode, setBarcode] = useState("");
  const [scanStatus, setScanStatus] = useState("");
  const [barcodeWarnings, setBarcodeWarnings] = useState<string[]>([]);
  const [isLookingUpBarcode, setIsLookingUpBarcode] = useState(false);
  const [isAnalyzingPhoto, setIsAnalyzingPhoto] = useState(false);
  const [photoStatus, setPhotoStatus] = useState("");
  const [captureMode, setCaptureMode] = useState<CaptureMode>("meal");
  const [labelStatus, setLabelStatus] = useState("");
  const [isReadingLabel, setIsReadingLabel] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const previewPhotoInputRef = useRef<HTMLInputElement>(null);
  const previewCameraInputRef = useRef<HTMLInputElement>(null);
  const labelInputRef = useRef<HTMLInputElement>(null);
  const labelLibraryInputRef = useRef<HTMLInputElement>(null);
  const {
    videoRef: mealCameraVideoRef,
    canvasRef: mealCameraCanvasRef,
    isOpen: mealCameraOpen,
    open: openMealCamera,
    stop: stopMealCamera,
    flip: flipMealCamera,
    capture: captureMealCameraFrame,
  } = useCameraCapture({
    onStatus: setPhotoStatus,
    messages: {
      unavailable: "Live camera access is unavailable. Use Choose photo instead.",
      denied: "Camera access was denied. Use Choose photo instead.",
      captureFailed: "Could not capture the camera image.",
    },
  });
  const {
    videoRef: labelCameraVideoRef,
    canvasRef: labelCameraCanvasRef,
    isOpen: labelCameraOpen,
    open: startLabelCamera,
    stop: stopLabelCamera,
    flip: flipLabelCamera,
    capture: captureLabelCameraFrame,
  } = useCameraCapture({
    video: { width: { ideal: 1920 }, height: { ideal: 1080 } },
    onStatus: setLabelStatus,
    messages: {
      unavailable: "Live camera access is unavailable. Use Choose label photo instead.",
      denied: "Camera access was denied. Use Choose label photo instead.",
      captureFailed: "Could not capture the label image.",
    },
  });

  const {
    videoRef: scannerVideoRef,
    isOpen: scannerOpen,
    start: startScanner,
    stop: stopScanner,
    flip: flipScannerCamera,
    torchSupported,
    torchOn,
    toggleTorch,
    zoomSupported,
    zoom,
    changeZoom,
  } = useBarcodeScanner({
    onDetected: (value) => void applyBarcode(value),
    onStatus: setScanStatus,
  });

  // Track the backend request
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  function switchCaptureMode(mode: CaptureMode) {
    if (mode === captureMode) return;

    const cameraWasOpen = mealCameraOpen || labelCameraOpen || scannerOpen;

    stopMealCamera();
    stopLabelCamera();
    stopScanner();
    setCaptureMode(mode);

    if (cameraWasOpen) {
      window.setTimeout(() => {
        if (mode === "meal") {
          void startMealCamera();
        } else if (mode === "label") {
          void startLabelCamera();
        } else {
          void startScanner();
        }
      }, 0);
    }
  }

  async function applyBarcode(value: string) {
    const trimmedBarcode = value.trim();

    if (!trimmedBarcode) {
      setScanStatus("Enter a barcode to continue.");
      return;
    }

    setBarcode(trimmedBarcode);
    stopScanner();
    setIsLookingUpBarcode(true);
    setScanStatus("Looking up product nutrition…");
    setBarcodeWarnings([]);

    try {
      const food = await getFoodByBarcode(trimmedBarcode);
      setBarcodeWarnings(food.warnings || []);

      setName(food.name || `Product barcode: ${trimmedBarcode}`);
      setCalories(formatNutritionValue(food.calories));
      setProtein(formatNutritionValue(food.protein));
      setCarbs(formatNutritionValue(food.carbs));
      setFat(formatNutritionValue(food.fat));

      const nutritionBasis = food.nutritionBasis || "per 100 g";
      const servingNote = food.servingSize
        ? ` Values are ${nutritionBasis}; package serving: ${food.servingSize}.`
        : ` Values are ${nutritionBasis}.`;
      setScanStatus(
        `Calories, protein, carbohydrates, and fat were added to Meal Details.${servingNote}`,
      );
    } catch {
      setName(
        (currentName) => currentName || `Product barcode: ${trimmedBarcode}`,
      );
      setScanStatus(
        "Could not find nutrition data. Enter the package label values manually.",
      );
    } finally {
      setIsLookingUpBarcode(false);
    }
  }

  async function analyzePhotoFile(file: File) {
    try {
      const photoData = await readPhotoForStorage(file);
      setMealPhoto(photoData);
      setVisionPhoto(photoData);
    } catch {
      setPhotoStatus("Could not attach this photo. You can still enter the meal manually.");
    }

    setIsAnalyzingPhoto(true);
    setPhotoStatus("Analyzing your meal photo…");
    setBarcodeWarnings([]);
    setError("");

    try {
      const result = await analyzeMealPhoto(file);
      const firstItem = result.items[0];
      if (!firstItem) throw new Error("No food was detected.");
      setBarcodeWarnings(createPhotoWarnings(result.detected_allergens, result.items));

      setName(createConciseMealName(result.items.map((item) => item.name)));
      setCalories(formatNutritionValue(result.total_calories));
      setProtein(
        formatNutritionValue(
          result.items.reduce((sum, item) => sum + item.protein_g, 0),
        ),
      );
      setCarbs(
        formatNutritionValue(
          result.items.reduce((sum, item) => sum + item.carbs_g, 0),
        ),
      );
      setFat(
        formatNutritionValue(
          result.items.reduce((sum, item) => sum + item.fat_g, 0),
        ),
      );
      setPhotoStatus(
        `Nutrition added from photo. ${result.confidence_explanation}`,
      );
    } catch (requestError) {
      console.error(requestError);
      const message =
        requestError instanceof Error
          ? requestError.message
          : "Could not analyze the photo.";
      setPhotoStatus(
        `${message} The photo is still attached. Enter the nutrition manually, then save the meal.`,
      );
    } finally {
      setIsAnalyzingPhoto(false);
    }
  }

  async function attachMealPhoto(file: File) {
    try {
      setMealPhoto(await readPhotoForStorage(file));
    } catch {
      setError("Could not attach this photo.");
    }
  }

  function handlePreviewTakePhoto() {
    const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    if (isMobileDevice) {
      setPhotoChooserOpen(false);
      previewCameraInputRef.current?.click();
      return;
    }

    void startMealCamera("attach");
  }

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await analyzePhotoFile(file);
  }

  async function analyzeLabelFile(file: File) {
    setIsReadingLabel(true);
    setLabelStatus("Reading the nutrition label…");
    setError("");

    try {
      const result = await analyzeNutritionLabel(file);
      setName((currentName) => currentName || result.product_name);
      setCalories(formatNutritionValue(result.calories));
      setProtein(formatNutritionValue(result.protein_g));
      setCarbs(formatNutritionValue(result.carbs_g));
      setFat(formatNutritionValue(result.fat_g));
      setLabelStatus(
        `Label values added ${result.nutrition_basis}. Review them before saving. ${result.confidence_explanation}`,
      );
    } catch (requestError) {
      const message =
        requestError instanceof Error
          ? requestError.message
          : "Could not read the nutrition label.";
      setLabelStatus(`${message} Try a closer, well-lit photo.`);
    } finally {
      setIsReadingLabel(false);
    }
  }

  async function handleLabelChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await analyzeLabelFile(file);
  }

  async function startMealCamera(purpose: "analyze" | "attach" = "analyze") {
    if (!(await openMealCamera())) return;
    mealCameraPurposeRef.current = purpose;
    setMealCameraPurpose(purpose);
    setPhotoChooserOpen(false);
  }

  async function captureMealPhoto() {
    const photoFile = await captureMealCameraFrame("meal-camera-photo.jpg", 0.9);
    if (!photoFile) return;
    if (mealCameraPurposeRef.current === "attach") {
      void attachMealPhoto(photoFile);
    } else {
      void analyzePhotoFile(photoFile);
    }
  }

  async function captureLabelPhoto() {
    const labelFile = await captureLabelCameraFrame("nutrition-label.jpg", 0.92);
    if (labelFile) void analyzeLabelFile(labelFile);
  }

  // Send the new meal to the Spring Boot backend
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setIsSaving(true);
    setError("");

    try {
      // POST the meal to /api/meals
      await createMeal({
        name: name.trim(),
        calories: Number(calories),
        protein: Number(protein),
        carbs: Number(carbs),
        fat: Number(fat),
        photo: mealPhoto || undefined,
      });

      // Return to the Dashboard after saving
      navigate("/dashboard");
    } catch (requestError) {
      console.error(requestError);

      setError(
        "Could not save the meal. Make sure the Spring Boot backend is running.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <main className="add-meal-main">
      {/* Page heading */}
      <header className="add-meal-header">
        <div>
          <p className="add-meal-label">Meal tracking</p>
          <h1>Add a Meal</h1>
          <p>Enter your meal’s nutrition information.</p>
        </div>

        <Link className="back-dashboard-button" to="/dashboard">
          <i className="bi bi-arrow-left" aria-hidden="true" />

          <span>Dashboard</span>
        </Link>
      </header>

      <div className="add-meal-content">
        {/* Meal form */}
        <section className="add-meal-form-card">
          <div className="form-card-heading">
            <h2>Meal Details</h2>
            <p>All fields are required before saving.</p>
          </div>

          <form onSubmit={handleSubmit} aria-busy={isSaving}>
            <section className="capture-workspace" aria-labelledby="capture-workspace-title">
              <div className="capture-workspace-heading">
                <div>
                  <p className="capture-eyebrow">AI scan · quick actions</p>
                  <h3 id="capture-workspace-title">Scan your meal</h3>
                </div>
                <i className="bi bi-camera2" aria-hidden="true" />
              </div>

              <div
                className="capture-mode-tabs"
                role="tablist"
                aria-label="Choose capture mode"
                style={
                  {
                    ["--capture-tab-index"]: ["meal", "label", "barcode"].indexOf(
                      captureMode,
                    ),
                  } as CSSProperties
                }
              >
                <span className="capture-mode-indicator" aria-hidden="true" />
                <button
                  className={captureMode === "meal" ? "active" : ""}
                  type="button"
                  role="tab"
                  aria-selected={captureMode === "meal"}
                  onClick={() => switchCaptureMode("meal")}
                >
                  <i className="bi bi-stars" aria-hidden="true" />
                  AI scan
                </button>
                <button
                  className={captureMode === "label" ? "active" : ""}
                  type="button"
                  role="tab"
                  aria-selected={captureMode === "label"}
                  onClick={() => switchCaptureMode("label")}
                >
                  <i className="bi bi-card-text" aria-hidden="true" />
                  Label
                </button>
                <button
                  className={captureMode === "barcode" ? "active" : ""}
                  type="button"
                  role="tab"
                  aria-selected={captureMode === "barcode"}
                  onClick={() => switchCaptureMode("barcode")}
                >
                  <i className="bi bi-upc-scan" aria-hidden="true" />
                  Barcode
                </button>
              </div>

              {captureMode === "meal" && <section
              className="photo-recognition capture-mode-panel"
              aria-labelledby="photo-recognition-title"
            >
              <div>
                <h3 id="photo-recognition-title">NutriVision AI</h3>
                <p>Upload a photo and we’ll estimate the nutrition for you.</p>
              </div>
              {mealCameraOpen && mealCameraPurpose === "analyze" && (
                <div className="meal-camera-preview">
                  <video ref={mealCameraVideoRef} muted playsInline />
                  <button
                    className="meal-flip-camera-button"
                    type="button"
                    onClick={() => void flipMealCamera()}
                    disabled={isAnalyzingPhoto}
                    aria-label="Switch camera"
                    title="Switch camera"
                  >
                    <i className="bi bi-arrow-repeat" aria-hidden="true" />
                  </button>
                  <div className="meal-camera-actions">
                    <button
                      className="meal-capture-button"
                      type="button"
                      onClick={() => void captureMealPhoto()}
                      disabled={isAnalyzingPhoto}
                    >
                      <span className="meal-capture-icon" aria-hidden="true">
                        <i className="bi bi-camera-fill" />
                      </span>
                      {isAnalyzingPhoto ? "Analyzing…" : "Capture photo"}
                    </button>
                    <button
                      className="meal-close-camera-button"
                      type="button"
                      onClick={stopMealCamera}
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
              <canvas
                ref={mealCameraCanvasRef}
                className="photo-input"
                aria-hidden="true"
              />
              <input
                ref={photoInputRef}
                className="photo-input"
                type="file"
                accept="image/*"
                onChange={(event) => void handlePhotoChange(event)}
                disabled={isSaving || isAnalyzingPhoto}
              />
              <div className="photo-recognition-actions">
                <button
                  className="photo-recognition-button"
                  type="button"
                  onClick={() => void startMealCamera()}
                  disabled={isSaving || isAnalyzingPhoto || mealCameraOpen}
                >
                  <i className="bi bi-camera-video" aria-hidden="true" />
                  Open live camera
                </button>
                <button
                  className="photo-recognition-button photo-upload-button"
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={isSaving || isAnalyzingPhoto || mealCameraOpen}
                >
                  <i className="bi bi-image" aria-hidden="true" />
                  {isAnalyzingPhoto ? "Analyzing…" : "Choose photo"}
                </button>
              </div>
              {visionPhoto && (
                <div className="meal-photo-preview">
                  <img src={visionPhoto} alt="Photo analyzed by NutriVision AI" />
                  <span>Photo analyzed by NutriVision AI</span>
                </div>
              )}
              {photoStatus && (
                <p className="photo-status" role="status">
                  {photoStatus}
                </p>
              )}
              {barcodeWarnings.length > 0 && (
                <div className="barcode-warning" role="alert">
                  <div className="barcode-warning-heading">
                    <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" />
                    <strong>Check this meal</strong>
                  </div>
                  <ul>
                    {barcodeWarnings.map((warning) => <li key={warning}>{warning}</li>)}
                  </ul>
                  <small>NutriVision detected a possible conflict with your saved preferences.</small>
                </div>
              )}
            </section>}

            {captureMode === "label" && <section className="label-scanner capture-mode-panel" aria-labelledby="label-scanner-title">
              <div className="label-scanner-heading">
                <div className="label-scanner-icon">
                  <i className="bi bi-card-text" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="label-scanner-title">Scan a nutrition label</h3>
                  <p>Point your camera at the Nutrition Facts panel.</p>
                </div>
                <button
                  className="open-scanner-button"
                  type="button"
                  onClick={() => void startLabelCamera()}
                  disabled={isSaving || labelCameraOpen || isReadingLabel}
                >
                  <i className="bi bi-camera" aria-hidden="true" />
                  Open camera
                </button>
              </div>
              <div className="label-scanner-note">
                <i className="bi bi-stars" aria-hidden="true" />
                <span>We'll read the serving size and core macros for you.</span>
              </div>

              {labelCameraOpen && (
                <div className="label-camera">
                  <video ref={labelCameraVideoRef} muted playsInline />
                  <span className="label-scanner-frame" aria-hidden="true" />
                  <button
                    className="label-flip-camera-button"
                    type="button"
                    onClick={() => void flipLabelCamera()}
                    disabled={isReadingLabel}
                    aria-label="Switch camera"
                    title="Switch camera"
                  >
                    <i className="bi bi-arrow-repeat" aria-hidden="true" />
                  </button>
                  <div className="label-camera-actions">
                    <button
                      className="label-capture-button"
                      type="button"
                      onClick={() => void captureLabelPhoto()}
                      disabled={isReadingLabel}
                    >
                      <span className="label-capture-icon" aria-hidden="true">
                        <i className="bi bi-camera-fill" />
                      </span>
                      {isReadingLabel ? "Reading label…" : "Capture label"}
                    </button>
                    <button
                      className="label-close-camera-button"
                      type="button"
                      onClick={stopLabelCamera}
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
              <canvas ref={labelCameraCanvasRef} className="photo-input" aria-hidden="true" />
              <input
                ref={labelInputRef}
                className="photo-input"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(event) => void handleLabelChange(event)}
                disabled={isSaving || isReadingLabel}
              />
              <input
                ref={labelLibraryInputRef}
                className="photo-input"
                type="file"
                accept="image/*"
                onChange={(event) => void handleLabelChange(event)}
                disabled={isSaving || isReadingLabel}
              />
              <div className="photo-recognition-actions">
                <button
                  className="photo-recognition-button"
                  type="button"
                  onClick={() => labelInputRef.current?.click()}
                  disabled={isSaving || isReadingLabel || labelCameraOpen}
                >
                  <i className="bi bi-camera" aria-hidden="true" />
                  Use phone camera
                </button>
                <button
                  className="photo-recognition-button photo-upload-button"
                  type="button"
                  onClick={() => labelLibraryInputRef.current?.click()}
                  disabled={isSaving || isReadingLabel || labelCameraOpen}
                >
                  <i className="bi bi-images" aria-hidden="true" />
                  Photo library
                </button>
              </div>
              {labelStatus && <p className="photo-status" role="status">{labelStatus}</p>}
            </section>}

            {captureMode === "barcode" && <section
              className="barcode-scanner capture-mode-panel"
              aria-labelledby="barcode-scanner-title"
            >
              <div className="barcode-scanner-heading">
                <div className="barcode-scanner-icon">
                  <i className="bi bi-upc-scan" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="barcode-scanner-title">Scan a barcode</h3>
                  <p>Use your camera to capture a packaged food’s code.</p>
                </div>
                <button
                  className="open-scanner-button"
                  type="button"
                  onClick={() => void startScanner()}
                  disabled={isSaving || scannerOpen || isLookingUpBarcode}
                >
                  <i className="bi bi-camera" aria-hidden="true" />
                  Open camera
                </button>
              </div>

              {scannerOpen && (
                <div className="barcode-camera">
                  <video ref={scannerVideoRef} muted playsInline />
                  <span className="scanner-frame" aria-hidden="true" />
                  <button
                    className="barcode-flip-camera-button"
                    type="button"
                    onClick={() => void flipScannerCamera()}
                    aria-label="Switch camera"
                    title="Switch camera"
                  >
                    <i className="bi bi-arrow-repeat" aria-hidden="true" />
                  </button>
                  {torchSupported && (
                    <button
                      type="button"
                      className="torch-button"
                      onClick={() => void toggleTorch()}
                    >
                      <i
                        className={`bi bi-${torchOn ? "flashlight-fill" : "flashlight"}`}
                        aria-hidden="true"
                      />
                      {torchOn ? "Light off" : "Light on"}
                    </button>
                  )}
                  {zoomSupported && (
                    <label className="zoom-control">
                      <i className="bi bi-zoom-in" aria-hidden="true" />
                      <span className="visually-hidden">Camera zoom</span>
                      <input
                        type="range"
                        min="1"
                        max="3"
                        step="0.1"
                        value={zoom}
                        onChange={(event) =>
                          void changeZoom(Number(event.target.value))
                        }
                      />
                    </label>
                  )}
                  <button type="button" onClick={stopScanner}>
                    <i className="bi bi-x-lg" aria-hidden="true" />
                    Close camera
                  </button>
                </div>
              )}

              <div className="barcode-manual-entry">
                <label htmlFor="barcodeInput">Or enter the barcode</label>
                <input
                  id="barcodeInput"
                  type="text"
                  inputMode="numeric"
                  value={barcode}
                  onChange={(event) => setBarcode(event.target.value)}
                  placeholder="For example, 012345678905"
                  disabled={isSaving || isLookingUpBarcode}
                />
                <button
                  type="button"
                  onClick={() => void applyBarcode(barcode)}
                  disabled={isSaving || isLookingUpBarcode}
                >
                  {isLookingUpBarcode ? "Looking up…" : "Use code"}
                </button>
              </div>

              {scanStatus && (
                <p className="barcode-status" role="status">
                  {scanStatus}
                </p>
              )}
              {barcodeWarnings.length > 0 && (
                <div className="barcode-warning" role="alert">
                  <div className="barcode-warning-heading">
                    <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" />
                    <strong>Check this product</strong>
                  </div>
                  <ul>
                    {barcodeWarnings.map((warning) => <li key={warning}>{warning}</li>)}
                  </ul>
                  <small>Review the package label before eating this product.</small>
                </div>
              )}
            </section>}
            </section>

            {/* Meal name */}
            <div className="meal-form-field">
              <label htmlFor="mealName">Meal name</label>

              <div className="meal-input">
                <i className="bi bi-egg-fried" aria-hidden="true" />

                <input
                  id="mealName"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="For example, chicken rice bowl"
                  autoComplete="off"
                  disabled={isSaving}
                  required
                />
              </div>
            </div>

            {/* Calories, protein and fat */}
            <div className="nutrition-fields">
              {/* Calories */}
              <div className="meal-form-field">
                <label htmlFor="calories">Calories</label>

                <div className="meal-input">
                  <i className="bi bi-fire" aria-hidden="true" />

                  <input
                    id="calories"
                    type="number"
                    min="0"
                    value={calories}
                    onChange={(event) => setCalories(event.target.value)}
                    placeholder="0"
                    disabled={isSaving}
                    required
                  />
                </div>

                <small>Total kcal</small>
              </div>

              {/* Protein */}
              <div className="meal-form-field">
                <label htmlFor="protein">Protein</label>

                <div className="meal-input protein-meal-input">
                  <MacroIcon type="protein" />

                  <input
                    id="protein"
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={protein}
                    onChange={(event) => setProtein(event.target.value)}
                    placeholder="0"
                    disabled={isSaving}
                    required
                  />
                </div>

                <small>Amount in grams</small>
              </div>

              {/* Carbohydrates */}
              <div className="meal-form-field">
                <label htmlFor="carbs">Carbohydrates</label>

                <div className="meal-input carbs-meal-input">
                  <MacroIcon type="carbs" />

                  <input
                    id="carbs"
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={carbs}
                    onChange={(event) => setCarbs(event.target.value)}
                    placeholder="0"
                    disabled={isSaving}
                    required
                  />
                </div>

                <small>Amount in grams</small>
              </div>

              {/* Fat */}
              <div className="meal-form-field">
                <label htmlFor="fat">Fat</label>

                <div className="meal-input fat-meal-input">
                  <MacroIcon type="fat" />

                  <input
                    id="fat"
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={fat}
                    onChange={(event) => setFat(event.target.value)}
                    placeholder="0"
                    disabled={isSaving}
                    required
                  />
                </div>

                <small>Amount in grams</small>
              </div>
            </div>

            {/* Display an error if the request fails */}
            {error && (
              <div className="alert alert-danger" role="alert">
                {error}
              </div>
            )}

            {/* Form buttons */}
            <div className="meal-form-actions">
              <button
                className="cancel-meal-button"
                type="button"
                onClick={() => navigate("/dashboard")}
                disabled={isSaving}
              >
                Cancel
              </button>

              <button
                className="save-meal-button"
                type="submit"
                disabled={isSaving}
              >
                {isSaving ? (
                  <>
                    <span
                      className="spinner-border spinner-border-sm"
                      aria-hidden="true"
                    />
                    Saving...
                  </>
                ) : (
                  <>
                    <i className="bi bi-check-lg" aria-hidden="true" />
                    Save Meal
                  </>
                )}
              </button>
            </div>
          </form>
        </section>

        {/* Helpful information */}
        <aside className="meal-information">
          {/* Quick tip */}
          {showTips && <section className="meal-tip-card">
            <div className="meal-tip-icon">
              <i className="bi bi-lightbulb" aria-hidden="true" />
            </div>

            <h2>Quick Tip</h2>

            <p>
              Use the food label or serving information for more accurate
              nutrition values.
            </p>
          </section>}

          {/* Live meal preview */}
          <section className="meal-preview-card">
            <h2>Meal Preview</h2>

            <div className="preview-meal-name">
              <div className="preview-photo-picker">
                <button
                  className="preview-meal-photo-button"
                  type="button"
                  onClick={() => setPhotoChooserOpen((isOpen) => !isOpen)}
                  aria-label="Add a photo to this meal"
                  aria-expanded={photoChooserOpen}
                >
                  {mealPhoto ? (
                    <img src={mealPhoto} alt="Selected meal" />
                  ) : (
                    <MealBowlIcon />
                  )}
                  <span className="preview-photo-camera-badge" aria-hidden="true">
                    <i className="bi bi-camera-fill" />
                  </span>
                </button>

                {photoChooserOpen && (
                  <div className="preview-photo-chooser" role="menu">
                    <button
                      type="button"
                      onClick={handlePreviewTakePhoto}
                      disabled={isSaving || isAnalyzingPhoto || mealCameraOpen}
                    >
                      <i className="bi bi-camera" aria-hidden="true" />
                      Take photo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoChooserOpen(false);
                        previewPhotoInputRef.current?.click();
                      }}
                      disabled={isSaving || isAnalyzingPhoto || mealCameraOpen}
                    >
                      <i className="bi bi-images" aria-hidden="true" />
                      Photo library
                    </button>
                  </div>
                )}
                <input
                  ref={previewPhotoInputRef}
                  className="photo-input"
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void attachMealPhoto(file);
                  }}
                />
                <input
                  ref={previewCameraInputRef}
                  className="photo-input"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void attachMealPhoto(file);
                  }}
                />
                {mealCameraOpen && mealCameraPurpose === "attach" && (
                  <div className="meal-camera-preview preview-attach-camera">
                    <video ref={mealCameraVideoRef} muted playsInline />
                    <button
                      className="meal-flip-camera-button"
                      type="button"
                      onClick={() => void flipMealCamera()}
                      aria-label="Switch camera"
                      title="Switch camera"
                    >
                      <i className="bi bi-arrow-repeat" aria-hidden="true" />
                    </button>
                    <div className="meal-camera-actions">
                      <button
                        className="meal-capture-button"
                        type="button"
                        onClick={() => void captureMealPhoto()}
                      >
                        <span className="meal-capture-icon" aria-hidden="true">
                          <i className="bi bi-camera-fill" />
                        </span>
                        Capture photo
                      </button>
                      <button
                        className="meal-close-camera-button"
                        type="button"
                        onClick={stopMealCamera}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <span>{name.trim() || "Your meal"}</span>
            </div>

            <div className="preview-information preview-calories">
              <span>
                <i className="bi bi-fire" aria-hidden="true" />
                Calories
              </span>
              <strong>{calories || "—"} kcal</strong>
            </div>

            <div className="preview-information preview-protein">
              <span>
                <MacroIcon type="protein" />
                Protein
              </span>
              <strong>{protein || "—"}g</strong>
            </div>

            <div className="preview-information preview-carbs">
              <span>
                <MacroIcon type="carbs" />
                Carbohydrates
              </span>
              <strong>{carbs || "—"}g</strong>
            </div>

            <div className="preview-information preview-fat">
              <span>
                <MacroIcon type="fat" />
                Fat
              </span>
              <strong>{fat || "—"}g</strong>
            </div>
          </section>

          {/* Privacy information */}
          <section className="meal-private-card">
            <p>
              <i className="bi bi-shield-check" aria-hidden="true" />
              Private by default
            </p>

            <span>Your meal will only appear in your nutrition history.</span>
          </section>
        </aside>
      </div>
    </main>
  );
}

export default AddMeal;
