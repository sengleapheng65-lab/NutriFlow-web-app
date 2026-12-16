package com.nutriflow.backend.config;

import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Limits high-risk authentication and image-analysis requests before they reach the controllers.
 * Limits are tracked per route and client IP for the configured time window. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 50)
public class RateLimitFilter extends OncePerRequestFilter {
    private final ConcurrentHashMap<String, RateLimitWindow> windows = new ConcurrentHashMap<>();
    private final AtomicLong lastSweep = new AtomicLong(System.currentTimeMillis());
    private final int authMaxRequests;
    private final int passwordResetMaxRequests;
    private final int visionMaxRequests;
    private final long windowMillis;
    private final int trustedProxyHops;
    private final String clientIpHeader;

    public RateLimitFilter(
        @Value("${app.rate-limit.auth-max-requests:10}") int authMaxRequests,
        @Value("${app.rate-limit.password-reset-max-requests:5}") int passwordResetMaxRequests,
        @Value("${app.rate-limit.vision-max-requests:30}") int visionMaxRequests,
        @Value("${app.rate-limit.window-seconds:900}") long windowSeconds,
        @Value("${app.rate-limit.trusted-proxy-hops:1}") int trustedProxyHops,
        @Value("${app.rate-limit.client-ip-header:}") String clientIpHeader
    ) {
        this.authMaxRequests = authMaxRequests;
        this.passwordResetMaxRequests = passwordResetMaxRequests;
        this.visionMaxRequests = visionMaxRequests;
        this.windowMillis = windowSeconds * 1_000;
        this.trustedProxyHops = Math.max(0, trustedProxyHops);
        this.clientIpHeader = clientIpHeader == null ? "" : clientIpHeader.trim();
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !"POST".equalsIgnoreCase(request.getMethod()) || limitFor(request.getRequestURI()) == null;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
        throws ServletException, IOException {
        int limit = limitFor(request.getRequestURI());
        long now = System.currentTimeMillis();
        sweepExpiredWindows(now);
        String key = request.getRequestURI() + ":" + clientIp(request);
        AtomicBoolean allowed = new AtomicBoolean(true);
        RateLimitWindow current = windows.compute(key, (ignored, previous) -> {
            if (previous == null || now - previous.startedAt() >= windowMillis) {
                return new RateLimitWindow(1, now);
            }
            if (previous.requests() >= limit) {
                allowed.set(false);
                return previous;
            }
            return new RateLimitWindow(previous.requests() + 1, previous.startedAt());
        });

        if (!allowed.get()) {
            long retryAfterSeconds = Math.max(1, (windowMillis - (now - current.startedAt()) + 999) / 1_000);
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setHeader("Retry-After", Long.toString(retryAfterSeconds));
            response.setContentType("application/json");
            response.getWriter().write("{\"message\":\"Too many attempts. Please try again later.\"}");
            return;
        }

        filterChain.doFilter(request, response);
    }

    /** Drops finished windows at most once per window length so the map cannot grow forever. */
    private void sweepExpiredWindows(long now) {
        long previous = lastSweep.get();
        if (now - previous < windowMillis || !lastSweep.compareAndSet(previous, now)) return;
        windows.entrySet().removeIf(entry -> now - entry.getValue().startedAt() >= windowMillis);
    }

    int trackedWindows() {
        return windows.size();
    }

    private Integer limitFor(String uri) {
        return switch (uri) {
            case "/api/auth/login", "/api/auth/register", "/api/auth/google", "/api/auth/google/code" -> authMaxRequests;
            case "/api/auth/forgot-password", "/api/auth/reset-password" -> passwordResetMaxRequests;
            case "/api/vision/nutrition", "/api/vision/nutrition-label" -> visionMaxRequests;
            default -> null;
        };
    }

    /**
     * Resolves the caller's IP without trusting anything the caller controls. Proxies append to
     * X-Forwarded-For, so the left side can be forged; the entry {@code trustedProxyHops} from the
     * right is the address our own outermost proxy saw.
     */
    String clientIp(HttpServletRequest request) {
        if (!clientIpHeader.isEmpty()) {
            String headerValue = request.getHeader(clientIpHeader);
            if (headerValue != null && !headerValue.isBlank()) return headerValue.trim();
        }
        if (trustedProxyHops > 0) {
            String forwardedFor = request.getHeader("X-Forwarded-For");
            if (forwardedFor != null && !forwardedFor.isBlank()) {
                String[] hops = forwardedFor.split(",");
                if (hops.length >= trustedProxyHops) {
                    String candidate = hops[hops.length - trustedProxyHops].trim();
                    if (!candidate.isEmpty()) return candidate;
                }
            }
        }
        return request.getRemoteAddr();
    }

    private record RateLimitWindow(int requests, long startedAt) {}
}
