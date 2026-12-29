# NutriFlow Architecture Design

## 1. System overview

NutriFlow separates the user interface, application/API layer, and data layer into independent parts.

```text
                    ┌────────────────────┐
                    │      NutriFlow     │
                    └─────────┬──────────┘
                              │
               ┌──────────────┴──────────────┐
               │                             │
               ▼                             ▼
     ┌───────────────────┐        ┌───────────────────┐
     │ React + TypeScript│        │    Spring Boot    │
     │     Frontend      │        │      Backend      │
     └─────────┬─────────┘        └─────────┬─────────┘
               │                             │
               │          REST API           │
               └────────────────────────────►│
                                             │
                                             ▼
                                   ┌───────────────────┐
                                   │    Data Layer     │
                                   └─────────┬─────────┘
                                             │
                                             ▼
                                   ┌───────────────────┐
                                   │    PostgreSQL     │
                                   └───────────────────┘
```

## 2. Frontend architecture

The frontend is a React and TypeScript application built with Vite. It is responsible for:

- User interface and responsive presentation
- Navigation and page routing
- Forms and client-side validation
- Nutrition calculations and goal progress
- Health profile information
- Theme and local preferences
- Requests to the backend API

Main frontend areas include `components/`, `pages/`, `services/`, `styles/`, and `types/`.

## 3. Backend architecture

The backend is a Java 21 Spring Boot application using REST controllers and service classes. It is responsible for:

- REST API endpoints
- Meal creation, retrieval, and deletion
- Application logic
- Unique meal IDs and server-side timestamps
- Authentication and profile-related API functionality as it is developed

Main backend areas include `controller/`, `service/`, `model/`, `repository/`, and `config/`.

## 4. Data layer

Spring Data JPA and PostgreSQL are included in the backend configuration. The application persists users, meals, meal-plan entries, and password-reset data in PostgreSQL.

Meal records are persisted in the deployed PostgreSQL database and associated with the authenticated user.

## 5. Request flow

```text
User
  │
  ▼
React + TypeScript frontend
  │
  │ HTTP/JSON REST request
  ▼
Spring Boot backend
  │
  ▼
Application services and data access
  │
  ▼
PostgreSQL data layer
  │
  ▼
JSON response to frontend
```

## 6. Deployment architecture

- The backend can be packaged and deployed with Docker.
- `render.yaml` defines the Render deployment configuration.
- PostgreSQL is supported for local development through Docker Compose.
- The frontend is built with Vite and has Vercel deployment configuration.
- A separate vision API service supports meal-photo and nutrition-label recognition.

## 7. Technology choices

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, React Router, Bootstrap |
| Backend | Java 21, Spring Boot, Spring Web MVC |
| Persistence | Spring Data JPA, PostgreSQL |
| Deployment | Docker, Docker Compose, Render, Vercel |
| API style | REST with JSON |

