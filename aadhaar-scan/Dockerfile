# One image: the server, plus the admin website built and served from /admin.
# Build from this folder:  docker build -t aadhaar-scan .

FROM node:22-slim AS admin
WORKDIR /admin
COPY admin/package.json admin/package-lock.json ./
RUN npm ci
COPY admin/ ./
RUN npm run build

FROM python:3.13-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

# OpenCV (card outline and OCR) needs these system libraries.
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY server/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# Download the OCR models at build time, so the first scan doesn't wait for a download.
RUN python -c "from rapidocr import RapidOCR; RapidOCR()"

COPY server/ ./
COPY --from=admin /admin/dist ./admin
RUN sed -i 's/\r$//' start.sh

EXPOSE 8000
CMD ["sh", "start.sh"]
