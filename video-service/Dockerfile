FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# ffprobe/ffmpeg：app 里会调用子进程
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt gunicorn

COPY . .

EXPOSE 18091

# 单 worker：异步任务存储（_generation_tasks）在内存中，多 worker 会导致状态不共享
# 视频生成耗时在后台线程中，不影响 HTTP 响应，单 worker 足够
# threads=4 保证并发轮询请求不阻塞
CMD ["gunicorn", "-b", "0.0.0.0:18091", "--workers", "1", "--threads", "4", "--timeout", "3600", "--graceful-timeout", "3600", "app:app"]
