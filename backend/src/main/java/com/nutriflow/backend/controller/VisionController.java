package com.nutriflow.backend.controller;

import java.io.IOException;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * Forwards meal-photo and nutrition-label images from signed-in users to the private
 * vision service. The browser never talks to that service, so only authenticated
 * NutriFlow users can spend the Groq API key.
 */
@RestController
@RequestMapping("/api/vision")
public class VisionController {
    static final long MAX_IMAGE_BYTES = 10L * 1024 * 1024;
    static final String SECRET_HEADER = "X-Vision-Api-Key";

    private final RestClient restClient;
    private final String visionApiSecret;

    public VisionController(
        @Value("${app.vision-api-url:http://127.0.0.1:8000}") String visionApiUrl,
        @Value("${app.vision-api-secret:}") String visionApiSecret
    ) {
        this.restClient = RestClient.builder().baseUrl(visionApiUrl.replaceAll("/$", "")).build();
        this.visionApiSecret = visionApiSecret;
    }

    @PostMapping(value = "/nutrition", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<String> analyzeMealPhoto(@RequestParam("file") MultipartFile file) {
        return forward("/api/v1/nutrition", file);
    }

    @PostMapping(value = "/nutrition-label", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<String> analyzeNutritionLabel(@RequestParam("file") MultipartFile file) {
        return forward("/api/v1/nutrition-label", file);
    }

    private ResponseEntity<String> forward(String path, MultipartFile file) {
        if (visionApiSecret.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Photo analysis is not configured.");
        }
        String contentType = file.getContentType();
        if (file.isEmpty() || contentType == null || !contentType.startsWith("image/")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Uploaded file must be an image.");
        }
        if (file.getSize() > MAX_IMAGE_BYTES) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Image must be 10 MB or smaller.");
        }

        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        try {
            String filename = file.getOriginalFilename() == null ? "upload" : file.getOriginalFilename();
            HttpHeaders partHeaders = new HttpHeaders();
            partHeaders.setContentType(MediaType.parseMediaType(contentType));
            body.add("file", new HttpEntity<>(new NamedImage(file.getBytes(), filename), partHeaders));
        } catch (IOException | IllegalArgumentException error) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Uploaded file could not be read.");
        }

        try {
            String result = restClient.post()
                .uri(path)
                .header(SECRET_HEADER, visionApiSecret)
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body)
                .retrieve()
                .body(String.class);
            return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(result);
        } catch (RestClientResponseException error) {
            // Pass through the user-facing validation errors; hide everything else.
            int status = error.getStatusCode().value();
            if (status == 400 || status == 413) {
                return ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON)
                    .body(error.getResponseBodyAsString());
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Image analysis is unavailable right now.");
        } catch (RestClientException error) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Image analysis is unavailable right now.");
        }
    }

    /** A byte array part that carries its own file name, so it is sent as a file upload. */
    private static final class NamedImage extends ByteArrayResource {
        private final String filename;

        NamedImage(byte[] bytes, String filename) {
            super(bytes);
            this.filename = filename;
        }

        @Override
        public String getFilename() {
            return filename;
        }
    }
}
