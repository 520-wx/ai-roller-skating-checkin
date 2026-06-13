# 传感器模型云部署（先部署这一步）

## 1. 上传目录到云服务器
把本地 `model_service_fastapi` 上传到服务器，例如：

```bash
scp -r model_service_fastapi root@<服务器IP>:/opt/skating-rf/
```

最终目录建议：

```text
/opt/skating-rf/model_service_fastapi
```

## 2. 服务器安装依赖并启动
在 Linux 服务器执行：

```bash
cd /opt/skating-rf/model_service_fastapi
chmod +x run_prod.sh
cp .env.example .env
./run_prod.sh
```

默认监听 `8000` 端口。

## 3. 健康检查
新开终端执行：

```bash
curl http://127.0.0.1:8000/health
```

预期：`"success": true`。

## 4. 验证云函数兼容接口

```bash
curl -X POST http://127.0.0.1:8000/infer \
  -H "Content-Type: application/json" \
  -d '{
    "scene":"sensor_session_analysis_v1",
    "version":"v1",
    "input":{
      "sessionId":"debug_001",
      "frames":[
        {
          "t":0.0,
          "points":{
            "head":{"ax":0.1,"ay":0.2,"az":9.7,"gx":0.1,"gy":0.1,"gz":0.1},
            "left_elbow":{"ax":0.1,"ay":0.2,"az":9.7,"gx":0.1,"gy":0.1,"gz":0.1},
            "right_elbow":{"ax":0.1,"ay":0.2,"az":9.7,"gx":0.1,"gy":0.1,"gz":0.1},
            "left_wrist":{"ax":0.1,"ay":0.2,"az":9.7,"gx":0.1,"gy":0.1,"gz":0.1},
            "right_wrist":{"ax":0.1,"ay":0.2,"az":9.7,"gx":0.1,"gy":0.1,"gz":0.1},
            "left_knee":{"ax":0.1,"ay":0.2,"az":9.7,"gx":0.1,"gy":0.1,"gz":0.1},
            "right_knee":{"ax":0.1,"ay":0.2,"az":9.7,"gx":0.1,"gy":0.1,"gz":0.1},
            "left_foot":{"ax":0.1,"ay":0.2,"az":9.7,"gx":0.1,"gy":0.1,"gz":0.1},
            "right_foot":{"ax":0.1,"ay":0.2,"az":9.7,"gx":0.1,"gy":0.1,"gz":0.1}
          }
        }
      ]
    }
  }'
```

预期响应里有：
- `success: true`
- `analysis.overallScore`
- `analysis.metrics`
- `analysis.sensorSession`

## 5. 小程序云函数参数（关键）
在微信云开发控制台给 `skateActionAnalyze` 设置环境变量：

```text
SENSOR_API_ENABLED=true
SENSOR_API_URL=https://<你的域名或公网IP>/infer
SENSOR_API_TIMEOUT_MS=20000
SENSOR_API_MODE=api_only
```

如果你服务端做了鉴权，再补：

```text
SENSOR_API_TOKEN=<你的token>
```

然后重新部署 `skateActionAnalyze` 云函数。

## 6. 推荐长期运行方式（systemd）
可选，把服务托管成 systemd：

```ini
[Unit]
Description=Skating RF Sensor API
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/skating-rf/model_service_fastapi
EnvironmentFile=/opt/skating-rf/model_service_fastapi/.env
ExecStart=/opt/skating-rf/model_service_fastapi/.venv/bin/uvicorn src.api:app --host 0.0.0.0 --port 8000 --workers 2
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

保存到：`/etc/systemd/system/skating-rf.service`，然后：

```bash
sudo systemctl daemon-reload
sudo systemctl enable skating-rf
sudo systemctl start skating-rf
sudo systemctl status skating-rf
```
