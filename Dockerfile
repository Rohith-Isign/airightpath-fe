# ---------- Stage 1: Build ----------
FROM node:24.22.2-bookworm-slim AS build

WORKDIR /app

# Copy package files
COPY package.json package-lock.json .npmrc ./

# Install dependencies
RUN npm ci --include=dev --no-audit && npm cache clean --force

# Copy source code
COPY . .

# Build the app (Vite → dist folder). Staging passes --build-arg VITE_BUILD_MODE=staging.
ARG VITE_BUILD_MODE=production
RUN npm run build -- --mode ${VITE_BUILD_MODE}


# ---------- Stage 2: Nginx ----------
FROM nginx:alpine

# Remove default config
RUN rm -rf /usr/share/nginx/html/*

# Copy built files
COPY --from=build /app/dist /usr/share/nginx/html

# Fix React Router issue
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]