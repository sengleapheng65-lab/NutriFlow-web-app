package com.nutriflow.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class RateLimitFilterTest {
    private static RateLimitFilter filter(int hops, String header) {
        return new RateLimitFilter(2, 2, 2, 900, hops, header);
    }

    private static MockHttpServletRequest login(String forwardedFor) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
        request.setRemoteAddr("10.0.0.1");
        if (forwardedFor != null) request.addHeader("X-Forwarded-For", forwardedFor);
        return request;
    }

    @Test
    void usesTheAddressAppendedByTheTrustedProxyNotTheCallersOwnValue() {
        RateLimitFilter filter = filter(1, "");
        assertThat(filter.clientIp(login("6.6.6.6, 203.0.113.9"))).isEqualTo("203.0.113.9");
    }

    @Test
    void ignoresForwardedForWhenNoProxyIsTrusted() {
        assertThat(filter(0, "").clientIp(login("6.6.6.6"))).isEqualTo("10.0.0.1");
    }

    @Test
    void prefersAConfiguredClientIpHeader() {
        MockHttpServletRequest request = login("6.6.6.6, 203.0.113.9");
        request.addHeader("True-Client-IP", "198.51.100.4");
        assertThat(filter(1, "True-Client-IP").clientIp(request)).isEqualTo("198.51.100.4");
    }

    @Test
    void spoofedForwardedForHeadersShareOneLimit() throws Exception {
        RateLimitFilter filter = filter(1, "");
        int lastStatus = 0;
        for (int attempt = 0; attempt < 3; attempt++) {
            // A new fake address on the left each time, but the proxy-appended address stays the same.
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(login("1.1.1." + attempt + ", 203.0.113.9"), response, new MockFilterChain());
            lastStatus = response.getStatus();
        }
        assertThat(lastStatus).isEqualTo(429);
    }

    @Test
    void expiredWindowsAreRemoved() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(2, 2, 2, 0, 1, "");
        for (int attempt = 0; attempt < 5; attempt++) {
            filter.doFilter(login("203.0.113." + attempt), new MockHttpServletResponse(), new MockFilterChain());
        }
        assertThat(filter.trackedWindows()).isLessThanOrEqualTo(1);
    }
}
