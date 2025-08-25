#!/bin/bash

# 火山引擎 DeepSeek 2API 启动脚本

echo "🚀 启动火山引擎 DeepSeek 2API 服务..."

# 检查是否存在 .env 文件
if [ ! -f ".env" ]; then
    echo "⚠️  未找到 .env 文件，正在创建..."
    cp .env.example .env
    echo "✅ 已创建 .env 文件，请编辑并填入你的火山引擎 API 配置"
    echo "📝 编辑完成后重新运行此脚本"
    exit 0
fi

# 检查 Node.js 是否安装
if ! command -v node &> /dev/null; then
    echo "❌ 未找到 Node.js，请先安装 Node.js"
    exit 1
fi

# 检查 npm 是否安装
if ! command -v npm &> /dev/null; then
    echo "❌ 未找到 npm，请先安装 npm"
    exit 1
fi

# 检查是否已安装依赖
if [ ! -d "node_modules" ]; then
    echo "📦 安装依赖..."
    npm install
    if [ $? -ne 0 ]; then
        echo "❌ 依赖安装失败"
        exit 1
    fi
    echo "✅ 依赖安装完成"
fi

# 启动服务
echo "🌟 启动服务..."
echo "📍 服务地址: http://localhost:3000"
echo "📖 API文档: http://localhost:3000/health"
echo "🛑 按 Ctrl+C 停止服务"
echo ""

npm start