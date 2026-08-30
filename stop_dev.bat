@echo off
chcp 65001
echo 正在查找端口8001进程并关闭
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8001" ^| findstr LISTENING') do (
    taskkill /F /PID %%a
    echo 已杀死进程 PID=%%a
)
echo 端口8001已释放
pause