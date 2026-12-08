package com.nutriflow.backend.controller;

import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;

import com.nutriflow.backend.model.User;
import com.nutriflow.backend.repository.UserRepository;
import com.nutriflow.backend.service.PasswordResetService;
import com.nutriflow.backend.service.AdminAccessService;
import com.nutriflow.backend.service.GoogleAuthService;

@RestController
@RequestMapping("/api/auth")
/** Owns account registration, session login, Google OAuth, and password-reset flows. */
public class AuthController {
    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final PasswordResetService passwordResetService;
    private final GoogleAuthService googleAuth;
    private final AdminAccessService adminAccess;
    private final CsrfTokenRepository csrfTokenRepository;
    @Value("${app.frontend-url:http://localhost:5173}")
    private String frontendUrl;
    private final SecurityContextRepository securityContextRepository = new HttpSessionSecurityContextRepository();

    public AuthController(UserRepository users, PasswordEncoder passwordEncoder, AuthenticationManager authenticationManager,
        PasswordResetService passwordResetService, GoogleAuthService googleAuth, AdminAccessService adminAccess,
        CsrfTokenRepository csrfTokenRepository) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.authenticationManager = authenticationManager;
        this.passwordResetService = passwordResetService;
        this.googleAuth = googleAuth;
        this.adminAccess = adminAccess;
        this.csrfTokenRepository = csrfTokenRepository;
    }

    /** Hands the frontend the CSRF token for its session; it is sent back in X-CSRF-TOKEN. */
    @GetMapping("/csrf")
    public Map<String, String> csrf(CsrfToken token) {
        return Map.of("headerName", token.getHeaderName(), "token", token.getToken());
    }

    @PostMapping("/register")
    public Map<String, Object> register(@RequestBody RegisterRequest request) {
        String email = normalizeEmail(request.email());
        if (request.fullName() == null || request.fullName().isBlank() || email.isBlank()
            || request.password() == null || request.password().length() < 8) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Name, email, and an 8-character password are required.");
        }
        if (users.existsByEmailIgnoreCase(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }
        try {
            User user = users.save(new User(request.fullName().trim(), email, passwordEncoder.encode(request.password())));
            return userResponse(user);
        } catch (DataIntegrityViolationException error) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }
    }

    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody LoginRequest request, HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        Authentication authentication = authenticationManager.authenticate(
            new UsernamePasswordAuthenticationToken(normalizeEmail(request.email()), request.password()));
        establishSession(authentication, httpRequest, httpResponse);
        User user = users.findByEmailIgnoreCase(authentication.getName()).orElseThrow();
        return userResponse(user);
    }

    @PostMapping("/google")
    public Map<String, Object> googleLogin(@RequestBody GoogleLoginRequest request,
        HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        if (!googleAuth.isConfigured() || request.credential() == null || request.credential().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Google sign-in is not configured.");
        }
        try {
            User user = findOrCreateGoogleUser(googleAuth.verifyIdToken(request.credential()), false);
            return signInGoogleUser(user, httpRequest, httpResponse);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Google sign-in was interrupted.");
        } catch (Exception error) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Google sign-in could not be verified.");
        }
    }

    @PostMapping("/google/code")
    public Map<String, Object> googleCodeLogin(@RequestBody GoogleCodeRequest request,
        HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        if (!googleAuth.supportsCodeFlow() || request.code() == null || request.code().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Google sign-in is not configured.");
        }
        String origin = httpRequest.getHeader("Origin");
        String redirectOrigin = origin == null || origin.isBlank() ? frontendUrl : origin;
        try {
            GoogleAuthService.GoogleIdentity identity = googleAuth.verifyCode(request.code(), redirectOrigin);
            User user = findOrCreateGoogleUser(identity, Boolean.TRUE.equals(request.register()));
            return signInGoogleUser(user, httpRequest, httpResponse);
        } catch (ExistingGoogleAccountException error) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this Google email already exists. Please sign in instead.");
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Google sign-in was interrupted.");
        } catch (Exception error) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Google sign-in could not be verified.");
        }
    }

    private User findOrCreateGoogleUser(GoogleAuthService.GoogleIdentity identity, boolean registerIntent) {
        String email = normalizeEmail(identity.email());
        if (email.isBlank()) throw new IllegalArgumentException("Google account has no email");
        if (registerIntent && users.existsByEmailIgnoreCase(email)) {
            throw new ExistingGoogleAccountException();
        }
        return users.findByEmailIgnoreCase(email).orElseGet(() ->
            users.save(new User(identity.name(), email,
                passwordEncoder.encode(java.util.UUID.randomUUID().toString()), false)));
    }

    private Map<String, Object> signInGoogleUser(User user, HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        Authentication authentication = UsernamePasswordAuthenticationToken.authenticated(
            user.getEmail(), null, authoritiesFor(user.getEmail()));
        establishSession(authentication, httpRequest, httpResponse);
        return userResponse(user);
    }

    private void establishSession(Authentication authentication, HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        // Give the signed-in user a new session ID so an ID planted before login
        // (session fixation) is useless, and drop the pre-login CSRF token.
        if (httpRequest.getSession(false) != null) {
            httpRequest.changeSessionId();
        }
        csrfTokenRepository.saveToken(null, httpRequest, httpResponse);
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, httpRequest, httpResponse);
    }

    @GetMapping("/me")
    public Map<String, Object> me(Authentication authentication) {
        if (authentication == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not signed in.");
        }
        User user = users.findByEmailIgnoreCase(authentication.getName()).orElseThrow();
        return userResponse(user);
    }

    @PostMapping("/logout")
    public void logout(HttpServletRequest request) {
        SecurityContextHolder.clearContext();
        if (request.getSession(false) != null) request.getSession(false).invalidate();
    }

    @PostMapping("/change-password")
    public Map<String, String> changePassword(@RequestBody ChangePasswordRequest request, Authentication authentication) {
        if (request.currentPassword() == null || request.newPassword() == null || request.newPassword().length() < 8) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Your new password must be at least 8 characters.");
        }
        User user = users.findByEmailIgnoreCase(authentication.getName()).orElseThrow();
        if (!passwordEncoder.matches(request.currentPassword(), user.getPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Your current password is incorrect.");
        }
        user.setPassword(passwordEncoder.encode(request.newPassword()));
        users.save(user);
        return Map.of("message", "Your password has been changed.");
    }

    @PostMapping("/set-password")
    public Map<String, String> setPassword(@RequestBody SetPasswordRequest request, Authentication authentication) {
        if (request.password() == null || request.password().length() < 8) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Your password must be at least 8 characters.");
        }
        User user = users.findByEmailIgnoreCase(authentication.getName()).orElseThrow();
        if (user.hasLocalPassword()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This account already has a password. Use Change Password instead.");
        }
        user.setPassword(passwordEncoder.encode(request.password()));
        user.setLocalPasswordSet(true);
        users.save(user);
        return Map.of("message", "Your NutriFlow password has been created.");
    }

    @PostMapping("/forgot-password")
    public Map<String, String> forgotPassword(@RequestBody ForgotPasswordRequest request) {
        users.findByEmailIgnoreCase(normalizeEmail(request.email())).ifPresent(passwordResetService::sendResetEmail);
        return Map.of("message", "If an account exists for that email, a reset link has been sent.");
    }

    @PostMapping("/reset-password")
    public Map<String, String> resetPassword(@RequestBody ResetPasswordRequest request) {
        if (request.password() == null || request.password().length() < 8) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be at least 8 characters.");
        }
        try {
            var resetToken = passwordResetService.findValidToken(request.token());
            User user = resetToken.getUser();
            user.setPassword(passwordEncoder.encode(request.password()));
            user.setLocalPasswordSet(true);
            users.save(user);
            passwordResetService.markUsed(resetToken);
            return Map.of("message", "Your password has been reset.");
        } catch (IllegalArgumentException | java.util.NoSuchElementException error) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Reset link is invalid or expired.");
        }
    }

    private Map<String, Object> userResponse(User user) {
        return Map.of("id", user.getId(), "fullName", user.getFullName(), "email", user.getEmail(),
            "isAdmin", adminAccess.isAdmin(user.getEmail()),
            "hasPassword", user.hasLocalPassword(),
            "needsPersonalization", needsPersonalization(user));
    }

    private boolean needsPersonalization(User user) {
        return !user.isPersonalizationSkipped()
            && (isBlank(user.getAge()) || isBlank(user.getHeight()) || isBlank(user.getWeight())
            || isBlank(user.getActivityLevel()));
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private java.util.List<org.springframework.security.core.GrantedAuthority> authoritiesFor(String email) {
        String role = adminAccess.isAdmin(email) ? "ROLE_ADMIN" : "ROLE_USER";
        return java.util.List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority(role));
    }

    private String normalizeEmail(String email) { return email == null ? "" : email.trim().toLowerCase(); }

    public record RegisterRequest(String fullName, String email, String password) {}
    public record LoginRequest(String email, String password) {}
    public record GoogleLoginRequest(String credential) {}
    public record GoogleCodeRequest(String code, Boolean register) {}
    public record ForgotPasswordRequest(String email) {}
    public record ResetPasswordRequest(String token, String password) {}
    public record ChangePasswordRequest(String currentPassword, String newPassword) {}
    public record SetPasswordRequest(String password) {}

    private static class ExistingGoogleAccountException extends RuntimeException {
        private static final long serialVersionUID = 1L;
    }
}
