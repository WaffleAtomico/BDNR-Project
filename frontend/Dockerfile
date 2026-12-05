FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
# Proxy target for /api (service name inside the compose network)
ENV VITE_PROXY_TARGET=http://backend:8000
# Bind mounts from Windows/macOS don't emit file events; poll instead
ENV VITE_USE_POLLING=true
EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "3000"]
