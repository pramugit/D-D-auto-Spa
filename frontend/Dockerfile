# Frontend image: Vite build served by nginx, which also proxies /api/* to the backend.
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_API_URL=/api
ARG VITE_STAFF_PORTAL_PATH=/staff-portal/login
# "true" for the public live demo: neutral name + RenderedBy logo (src/config/brand.ts).
ARG VITE_DEMO_BRAND=false
ENV VITE_API_URL=$VITE_API_URL VITE_STAFF_PORTAL_PATH=$VITE_STAFF_PORTAL_PATH VITE_DEMO_BRAND=$VITE_DEMO_BRAND
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
