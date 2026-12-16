package com.nutriflow.backend.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import com.nutriflow.backend.model.User;
import com.nutriflow.backend.repository.UserRepository;
import com.nutriflow.backend.service.AdminAccessService;
import com.nutriflow.backend.service.GoogleAuthService;
import com.nutriflow.backend.service.PasswordResetService;

@ExtendWith(MockitoExtension.class)
class AuthControllerTest {
    @Mock UserRepository users;
    @Mock PasswordEncoder passwordEncoder;
    @Mock org.springframework.security.authentication.AuthenticationManager authenticationManager;
    @Mock PasswordResetService passwordResetService;
    @Mock GoogleAuthService googleAuth;
    @Mock AdminAccessService adminAccess;
    @Mock Authentication authentication;
    @Mock org.springframework.security.web.csrf.CsrfTokenRepository csrfTokenRepository;

    @Test
    void changePasswordVerifiesCurrentPasswordAndStoresHash() {
        AuthController controller = new AuthController(users, passwordEncoder, authenticationManager,
                passwordResetService, googleAuth, adminAccess, csrfTokenRepository);
        User user = new User("Test User", "test@example.com", "old-hash");
        when(authentication.getName()).thenReturn("test@example.com");
        when(users.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("old-password", "old-hash")).thenReturn(true);
        when(passwordEncoder.encode("new-password")).thenReturn("new-hash");

        var response = controller.changePassword(
                new AuthController.ChangePasswordRequest("old-password", "new-password"), authentication);

        assertThat(response.get("message")).isEqualTo("Your password has been changed.");
        assertThat(user.getPassword()).isEqualTo("new-hash");
        verify(users).save(user);
    }

    @Test
    void changePasswordRejectsAnIncorrectCurrentPassword() {
        AuthController controller = new AuthController(users, passwordEncoder, authenticationManager,
                passwordResetService, googleAuth, adminAccess, csrfTokenRepository);
        User user = new User("Test User", "test@example.com", "old-hash");
        when(authentication.getName()).thenReturn("test@example.com");
        when(users.findByEmailIgnoreCase("test@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("wrong-password", "old-hash")).thenReturn(false);

        assertThatThrownBy(() -> controller.changePassword(
                new AuthController.ChangePasswordRequest("wrong-password", "new-password"), authentication))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Your current password is incorrect.");
        verify(users, never()).save(any(User.class));
    }
}
