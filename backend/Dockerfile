# syntax=docker/dockerfile:1
#
# Build from the REPOSITORY ROOT (the image needs content/ and contract/ too):
#   docker build -f backend/Dockerfile -t jetbrillion .
# Run:
#   docker run -p 8080:8080 -e DEVICE_KEYS=tablet1,tablet2 -v jetbrillion-data:/data jetbrillion

FROM golang:1.26-alpine AS build
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
COPY content/ /src/content/
COPY contract/ /src/contract/
# modernc.org/sqlite is pure Go, so the binary is fully static.
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/jetbrillion ./cmd/jetbrillion
# Invalid question content fails the image build, not the booth.
RUN /out/jetbrillion validate-content /src/content
RUN mkdir -p /out/data

# --- Client: the Angular app, served by the same binary (STATIC_DIR) ----------
FROM node:24-alpine AS client
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
# The app imports contract/ (username blocklist), so it sits next to frontend/ as in the repo.
COPY contract/ /src/contract/
RUN npx ng build
# -----------------------------------------------------------------------------

# distroless/static: no shell, no package manager, runs as a non-root user.
FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=build /out/jetbrillion /app/jetbrillion
COPY --from=build /src/content /app/content
COPY --from=build /src/contract/username_blocklist.json /app/contract/username_blocklist.json
COPY --from=build --chown=nonroot:nonroot /out/data /data
COPY --from=client /src/frontend/dist/frontend/browser /app/www

ENV PORT=8080 \
    CONTENT_DIR=/app/content \
    DB_DSN="file:/data/jetbrillion.db?_pragma=journal_mode(WAL)" \
    USERNAME_BLOCKLIST=/app/contract/username_blocklist.json     STATIC_DIR=/app/www

# The SQLite database lives here: keep it on a volume, back it up by copying it.
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD ["/app/jetbrillion", "healthcheck"]
ENTRYPOINT ["/app/jetbrillion"]
CMD ["serve"]
