FROM python:3.13-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

# OpenCV (used by the PAN-card OCR) needs these system libraries.
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# Download the OCR models now, at build time, so the first PAN check doesn't wait for a download.
RUN python -c "from rapidocr import RapidOCR; RapidOCR()"

COPY . .
# Strip Windows line endings in case the repo was checked out with CRLF.
RUN sed -i 's/\r$//' start.sh

EXPOSE 8000
CMD ["sh", "start.sh"]
