# syntax=docker/dockerfile:1
# Portal RH (empleador) servida con nginx.
#
#   docker build -t checador-empleador .
#   docker run --rm -p 8080:80 checador-empleador      →  http://localhost:8080

# ── 1. Compilación ─────────────────────────────────────────────
FROM node:24-alpine AS compilacion
WORKDIR /app

# Primero solo el package.json: las dependencias se reutilizan de la caché si no cambian.
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

COPY . .
# URL de la API y de la app del kiosco que quedan dentro de la app. Vacías: las de src/environments/environment.prod.ts.
#   docker build --build-arg API_URL=http://localhost:5081 --build-arg KIOSCO_URL=http://localhost:4202 -t checador-empleador .
ARG API_URL=
ARG KIOSCO_URL=
RUN if [ -n "$API_URL" ]; then \
      sed -i -E "s|apiUrl: '[^']*'|apiUrl: '$API_URL'|" src/environments/environment.prod.ts && \
      grep -q "apiUrl: '$API_URL'" src/environments/environment.prod.ts; \
    fi && if [ -n "$KIOSCO_URL" ]; then \
      sed -i -E "s|kioscoUrl: '[^']*'|kioscoUrl: '$KIOSCO_URL'|" src/environments/environment.prod.ts && \
      grep -q "kioscoUrl: '$KIOSCO_URL'" src/environments/environment.prod.ts; \
    fi && npm run build

# ── 2. Servidor ────────────────────────────────────────────────
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=compilacion /app/www/ /usr/share/nginx/html/

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1/salud || exit 1
