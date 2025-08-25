# 火山引擎 DeepSeek 2API 部署指南

本文档提供了将火山引擎 DeepSeek 2API 服务部署到不同平台的详细指南。

## 目录

- [本地部署](#本地部署)
- [Docker 部署](#docker-部署)
- [云平台部署](#云平台部署)
  - [Vercel](#vercel)
  - [Railway](#railway)
  - [Render](#render)
  - [Heroku](#heroku)
  - [阿里云/腾讯云](#阿里云腾讯云)
- [Nginx 反向代理](#nginx-反向代理)
- [PM2 进程管理](#pm2-进程管理)
- [安全配置](#安全配置)

## 本地部署

### 前提条件

- Node.js 16+ 
- npm 或 yarn

### 部署步骤

1. **克隆项目**
   ```bash
   git clone <your-repo-url>
   cd huoshan-deepseek-2api
   ```

2. **安装依赖**
   ```bash
   npm install
   ```

3. **配置环境变量**
   ```bash
   cp .env.example .env
   # 编辑 .env 文件，填入火山引擎 API 配置
   ```

4. **启动服务**
   ```bash
   # 使用启动脚本（推荐）
   ./start.sh    # Linux/Mac
   start.bat     # Windows
   
   # 或使用 npm
   npm start
   ```

5. **验证服务**
   ```bash
   npm test
   ```

服务将在 `http://localhost:3000` 启动。

## Docker 部署

### 构建镜像

```bash
# 构建镜像
docker build -t huoshan-deepseek-2api .

# 运行容器
docker run -d \
  --name huoshan-deepseek-2api \
  -p 3000:3000 \
  --env-file .env \
  huoshan-deepseek-2api
```

### 使用 Docker Compose

创建 `docker-compose.yml` 文件：

```yaml
version: '3.8'

services:
  huoshan-deepseek-2api:
    build: .
    ports:
      - "3000:3000"
    env_file:
      - .env
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
```

启动服务：

```bash
docker-compose up -d
```

## 云平台部署

### Vercel

1. **准备项目**
   - 确保代码已推送到 GitHub/GitLab
   - 在项目根目录创建 `vercel.json`：

   ```json
   {
     "builds": [
       {
         "src": "index.js",
         "use": "@vercel/node"
       }
     ],
     "env": {
       "VOLCENGINE_API_URL": "@volcengine_api_url",
       "VOLCENGINE_X_WEB_ID": "@volcengine_x_web_id",
       "VOLCENGINE_AUTHORIZATION": "@volcengine_authorization"
     }
   }
   ```

2. **部署到 Vercel**
   - 登录 [vercel.com](https://vercel.com)
   - 导入项目
   - 配置环境变量
   - 部署

### Railway

1. **准备项目**
   - 将代码推送到 GitHub
   - 创建 `railway.toml`：

   ```toml
   [build]
   command = "npm install"

   [deploy]
   startCommand = "npm start"

   [env]
   NODE_ENV = "production"
   PORT = "3000"
   ```

2. **部署到 Railway**
   - 登录 [railway.app](https://railway.app)
   - 连接 GitHub 仓库
   - 配置环境变量
   - 部署

### Render

1. **准备项目**
   - 将代码推送到 GitHub
   - 创建 `render.yaml`：

   ```yaml
   services:
     - type: web
       name: huoshan-deepseek-2api
       env: node
       buildCommand: npm install
       startCommand: npm start
       envVars:
         - key: NODE_ENV
           value: production
         - key: PORT
           value: 3000
         - key: VOLCENGINE_API_URL
           sync: false
         - key: VOLCENGINE_X_WEB_ID
           sync: false
         - key: VOLCENGINE_AUTHORIZATION
           sync: false
   ```

2. **部署到 Render**
   - 登录 [render.com](https://render.com)
   - 创建新的 Web Service
   - 连接 GitHub 仓库
   - 配置环境变量
   - 部署

### Heroku

1. **准备项目**
   - 创建 `Procfile`：

   ```
   web: npm start
   ```

   - 创建 `heroku.yml`：

   ```yaml
   build:
     docker:
       web: Dockerfile
   run:
     web: npm start
   ```

2. **部署到 Heroku**
   ```bash
   # 安装 Heroku CLI
   heroku login
   
   # 创建应用
   heroku create your-app-name
   
   # 设置环境变量
   heroku config:set VOLCENGINE_API_URL=your_api_url
   heroku config:set VOLCENGINE_X_WEB_ID=your_x_web_id
   heroku config:set VOLCENGINE_AUTHORIZATION=your_authorization
   
   # 部署
   git push heroku main
   ```

### 阿里云/腾讯云

#### 阿里云 ECS

1. **购买 ECS 实例**
   - 选择 Ubuntu 20.04 或 CentOS 7+
   - 确保安全组开放 3000 端口

2. **部署应用**
   ```bash
   # 连接服务器
   ssh root@your-server-ip
   
   # 安装 Node.js
   curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
   sudo apt-get install -y nodejs
   
   # 克隆项目
   git clone <your-repo-url>
   cd huoshan-deepseek-2api
   
   # 安装 PM2
   npm install -g pm2
   
   # 安装依赖
   npm install
   
   # 配置环境变量
   cp .env.example .env
   nano .env
   
   # 启动服务
   pm2 start index.js --name "huoshan-deepseek-2api"
   pm2 save
   pm2 startup
   ```

#### 腾讯云 CVM

1. **购买 CVM 实例**
   - 选择 Ubuntu 20.04 或 CentOS 7+
   - 确保安全组开放 3000 端口

2. **部署应用**
   ```bash
   # 连接服务器
   ssh root@your-server-ip
   
   # 安装 Node.js
   curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
   sudo apt-get install -y nodejs
   
   # 克隆项目
   git clone <your-repo-url>
   cd huoshan-deepseek-2api
   
   # 安装 PM2
   npm install -g pm2
   
   # 安装依赖
   npm install
   
   # 配置环境变量
   cp .env.example .env
   nano .env
   
   # 启动服务
   pm2 start index.js --name "huoshan-deepseek-2api"
   pm2 save
   pm2 startup
   ```

## Nginx 反向代理

### 安装 Nginx

```bash
# Ubuntu/Debian
sudo apt update
sudo apt install nginx

# CentOS/RHEL
sudo yum install epel-release
sudo yum install nginx
```

### 配置 Nginx

创建 `/etc/nginx/sites-available/huoshan-deepseek-2api`：

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_buffering off;
    }
}
```

启用配置：

```bash
sudo ln -s /etc/nginx/sites-available/huoshan-deepseek-2api /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### 配置 SSL（可选）

使用 Let's Encrypt 免费证书：

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

## PM2 进程管理

### 安装 PM2

```bash
npm install -g pm2
```

### 创建 PM2 配置文件

创建 `ecosystem.config.js`：

```javascript
module.exports = {
  apps: [{
    name: 'huoshan-deepseek-2api',
    script: 'index.js',
    instances: 'max',
    exec_mode: 'cluster',
    env: {
      NODE_ENV: 'development',
      PORT: 3000
    },
    env_production: {
      NODE_ENV: 'production',
      PORT: 3000
    }
  }]
};
```

### 启动服务

```bash
# 开发环境
pm2 start ecosystem.config.js --env development

# 生产环境
pm2 start ecosystem.config.js --env production

# 保存 PM2 配置
pm2 save

# 设置开机自启
pm2 startup
```

### 常用 PM2 命令

```bash
# 查看状态
pm2 status

# 查看日志
pm2 logs

# 重启服务
pm2 restart huoshan-deepseek-2api

# 停止服务
pm2 stop huoshan-deepseek-2api

# 删除服务
pm2 delete huoshan-deepseek-2api

# 监控
pm2 monit
```

## 安全配置

### 1. 环境变量安全

- 永远不要将 `.env` 文件提交到版本控制
- 使用强密码和安全的 API 密钥
- 定期更换 API 密钥

### 2. 网络安全

- 使用防火墙限制访问
- 配置 SSL/TLS 加密
- 使用 API 密钥认证

### 3. 服务器安全

- 定期更新系统和依赖
- 使用非 root 用户运行服务
- 配置日志监控

### 4. API 安全

- 实现速率限制
- 验证输入参数
- 记录访问日志

## 监控和日志

### 日志配置

```javascript
// 在 index.js 中添加日志配置
const fs = require('fs');
const path = require('path');

// 确保日志目录存在
const logDir = path.join(__dirname, 'logs');
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir);
}

// 配置日志
const accessLogStream = fs.createWriteStream(
  path.join(logDir, 'access.log'),
  { flags: 'a' }
);

// 使用 morgan 中间件记录访问日志
app.use(morgan('combined', { stream: accessLogStream }));
```

### 监控配置

```bash
# 安装监控工具
npm install pm2-web

# 启动监控
pm2-web
```

## 故障排除

### 常见问题

1. **端口被占用**
   ```bash
   # 查看端口占用
   netstat -tlnp | grep :3000
   
   # 杀死进程
   kill -9 <pid>
   ```

2. **内存不足**
   ```bash
   # 查看内存使用
   free -h
   
   # 重启服务
   pm2 restart huoshan-deepseek-2api
   ```

3. **API 限流**
   - 检查火山引擎 API 配额
   - 实现请求队列
   - 使用多个 API 密钥

### 性能优化

1. **启用压缩**
   ```javascript
   const compression = require('compression');
   app.use(compression());
   ```

2. **使用缓存**
   ```javascript
   const apicache = require('apicache');
   const cache = apicache.middleware;
   app.use(cache('10 minutes'));
   ```

3. **负载均衡**
   ```javascript
   // 使用 PM2 集群模式
   pm2 start index.js -i max
   ```

---

如有任何问题或需要帮助，请参考 [README.md](README.md) 或提交 Issue。