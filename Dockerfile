FROM node:26.14.0-slim

ENV NODE_ENV=production

WORKDIR /app

# Copy package files first so npm ci is cached when only source files change.
COPY package.json package-lock.json ./
RUN npm ci

COPY payroll.ts employees.csv tsconfig.json ./

CMD ["npm", "start"]
