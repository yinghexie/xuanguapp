@echo off
chcp 65001
echo 正在启动项目开发服务 端口:8001
echo 访问地址: http://localhost:8001
echo 关闭此窗口即可停止服务
npm run dev -- --port 8001
pause