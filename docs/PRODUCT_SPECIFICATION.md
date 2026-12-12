# NutriFlow Product Specification

## 1. Product overview

NutriFlow is a full-stack nutrition tracking web application. It helps users log meals, monitor daily nutrition, set personal goals, and understand their eating habits through a responsive interface.

## 2. Product goals

- Make meal logging simple.
- Give users a quick view of daily nutrition.
- Support personalized nutrition goals.
- Help users review their meal history.
- Provide basic health estimates for educational and informational use.

## 3. Target users

The application is intended for people who want to track meals, monitor calories and macronutrients, and manage personal nutrition goals.

## 4. Functional requirements

### Nutrition dashboard

The dashboard should display daily calorie intake, remaining calories, protein, carbohydrates, fat, progress toward nutrition goals, and recently logged meals.

### Meal logging

Users should be able to add a meal with its name, calories, protein, carbohydrates, and fat. Each stored meal receives a unique ID and creation timestamp. Users should also be able to remove meals.

### Nutrition goals

Users should be able to create personalized daily targets. The documented default goals are:

| Nutrient | Default goal |
| --- | ---: |
| Calories | 2,000 kcal |
| Protein | 120 g |
| Carbohydrates | 250 g |
| Fat | 65 g |

### Meal history

Users should be able to view, search, sort, summarize, and delete logged meals. Supported summaries include total calories, protein, carbohydrates, and fat.

### Health profile

Users should be able to maintain their full name, email, biography, age, gender, height, weight, activity level, and profile picture. The application calculates BMI, BMR using the Mifflin-St Jeor equation, and TDEE using activity level.

### Preferences and settings

Users should be able to switch between light and dark mode, manage nutrition tips, save preferences, manage goals, clear meal history, and manage application data.

## 5. API requirements

The backend exposes REST endpoints for meal operations:

```http
GET /api/meals
POST /api/meals
DELETE /api/meals/{id}
```

Example meal payload:

```json
{
  "name": "Chicken Rice Bowl",
  "calories": 650,
  "protein": 45,
  "carbs": 70,
  "fat": 18
}
```

## 6. Non-functional requirements

- Responsive web interface.
- Frontend and backend communicate through REST APIs.
- Frontend uses React and TypeScript.
- Backend uses Java 21 and Spring Boot.
- The application should support MySQL persistence as development continues.
- Health calculations are informational and do not replace professional medical advice.

## 7. Current constraints

Advanced nutrition charts, periodic nutrition reports, saved-meal categories, and historical weight tracking are not yet implemented.

