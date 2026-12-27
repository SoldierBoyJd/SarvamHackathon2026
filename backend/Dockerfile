FROM python:3.14-slim
WORKDIR /service
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --system --uid 10001 apnaa
COPY app app
COPY migrations migrations
COPY scripts scripts
COPY alembic.ini .
USER apnaa
EXPOSE 8000
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000","--no-access-log","--ws-max-size","65536","--ws-max-queue","8"]
