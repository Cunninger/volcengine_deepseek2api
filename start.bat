@echo off
chcp 65001 > nul
title 火山引擎 DeepSeek 2API 服务

echo 🚀 启动火山引擎 DeepSeek 2API 服务...
echo.

REM 检查是否存在 .env 文件
if not exist ".env" (
    echo ⚠️  未找到 .env 文件，正在创建...
    copy ".env.example" ".env" > nul
    echo ✅ 已创建 .env 文件，请编辑并填入你的火山引擎 API 配置
    echo 📝 编辑完成后重新运行此脚本
    pause
    exit /b 0
)

REM 检查 Node.js 是否安装
node --version > nul 2>&1
if errorlevel 1 (
    echo ❌ 未找到 Node.js，请先安装 Node.js
    pause
    exit /b 1
)

REM 检查 npm 是否安装
npm --version > nul 2>&1
if errorlevel 1 (
    echo ❌ 未找到 npm，请先安装 npm
    pause
    exit /b 1
)

REM 检查是否已安装依赖
if not exist "node_modules" (
    echo 📦 安装依赖...
    npm install
    if errorlevel 1 (
        echo ❌ 依赖安装失败
        pause
        exit /b 1
    )
    echo ✅ 依赖安装完成
)

REM 启动服务
echo 🌟 启动服务...
echo 📍 服务地址: http://localhost:3000
echo 📖 健康检查: http://localhost:3000/health
echo 🛑 按 Ctrl+C 停止服务
echo.

npm start