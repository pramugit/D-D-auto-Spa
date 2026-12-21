# Frontend image: Vite build served by nginx, which also proxies /api/* to the backend.
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_API_URL=/api
ARG VITE_STAFF_PORTAL_PATH=/staff-portal/login
ENV VITE_API_URL=$VITE_API_URL VITE_STAFF_PORTAL_PATH=$VITE_STAFF_PORTAL_PATH
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
