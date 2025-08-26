require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const webIdManager = require('./webid-manager');
const app = express();
const PORT = process.env.PORT || 3000;

// 中间件
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// 支持的模型列表
const SUPPORTED_MODELS = [
  {
    id: 'deepseek-v3-1',
    name: 'DeepSeek-V3-1',
    volcengineModelName: 'deepseek-v3-1',
    volcengineModelVersion: '250821'
  },
  {
    id: 'deepseek-r1',
    name: 'DeepSeek-R1',
    volcengineModelName: 'deepseek-r1-1',
    volcengineModelVersion: '250821'
  }
];

// 生成随机请求头，避免风控
function generateRandomHeaders() {
  const userAgents = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36'
  ];

  // 获取可用的VOLCENGINE_X_WEB_ID（跳过连续失败的ID）
  const availableWebId = webIdManager.getNextAvailableId();
  if (!availableWebId) {
    throw new Error('没有可用的VOLCENGINE_X_WEB_ID，请添加新的ID');
  }

  return {
    'Accept': '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Origin': 'https://exp.volcengine.com',
    'Pragma': 'no-cache',
    'Referer': 'https://exp.volcengine.com/',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-site',
    'User-Agent': userAgents[Math.floor(Math.random() * userAgents.length)],
    'sec-ch-ua': '"Not;A=Brand";v="99", "Google Chrome";v="139", "Chromium";v="139"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
    'x-web-id': availableWebId,
    'Authorization': process.env.VOLCENGINE_AUTHORIZATION,
    'Content-Type': 'application/json'
  };
}

// 将OpenAI消息格式转换为火山引擎格式
function convertMessagesToVolcengine(messages) {
  return messages.map(msg => ({
    content: [
      {
        type: 'text',
        text: msg.content
      }
    ],
    role: msg.role
  }));
}

// 将火山引擎SSE响应转换为OpenAI格式
function convertVolcengineSSEToOpenAI(data) {
  try {
    const volcengineData = JSON.parse(data);
    
    // 如果是usage信息，转换为OpenAI格式
    if (volcengineData.usage) {
      return {
        id: volcengineData.id || 'chatcmpl-' + Date.now(),
        object: 'chat.completion.chunk',
        created: volcengineData.created || Math.floor(Date.now() / 1000),
        model: volcengineData.model || 'deepseek-v3',
        choices: [],
        usage: {
          prompt_tokens: volcengineData.usage.prompt_tokens || 0,
          completion_tokens: volcengineData.usage.completion_tokens || 0,
          total_tokens: volcengineData.usage.total_tokens || 0,
          completion_tokens_details: {
            reasoning_tokens: volcengineData.usage.completion_tokens_details?.reasoning_tokens || 0
          }
        }
      };
    }
    
    // 如果是正常的聊天响应
    if (volcengineData.choices && volcengineData.choices.length > 0) {
      const choice = volcengineData.choices[0];
      return {
        id: volcengineData.id || 'chatcmpl-' + Date.now(),
        object: 'chat.completion.chunk',
        created: volcengineData.created || Math.floor(Date.now() / 1000),
        model: volcengineData.model || 'deepseek-v3',
        choices: [{
          index: choice.index || 0,
          delta: {
            role: choice.delta?.role || 'assistant',
            content: choice.delta?.content || ''
          },
          finish_reason: choice.finish_reason || null
        }]
      };
    }
    
    // 如果是[DONE]信号
    if (data === '[DONE]') {
      return 'data: [DONE]\n\n';
    }
    
    return null;
  } catch (error) {
    console.error('转换火山引擎响应时出错:', error);
    return null;
  }
}

// GET /v1/models - 列出可用模型
app.get('/v1/models', (req, res) => {
  const currentTimestamp = Math.floor(Date.now() / 1000);
  
  const modelsResponse = {
    object: 'list',
    data: SUPPORTED_MODELS.map(model => ({
      id: model.id,
      object: 'model',
      created: currentTimestamp,
      owned_by: 'volcengine'
    }))
  };
  
  res.json(modelsResponse);
});

// POST /v1/chat/completions - 聊天完成接口
app.post('/v1/chat/completions', async (req, res) => {
  try {
    const { model, messages, stream = false, temperature, max_tokens, top_p, frequency_penalty, presence_penalty, stop } = req.body;
    
    // 验证必要字段
    if (!model) {
      return res.status(400).json({
        error: {
          message: 'Missing required field: model',
          type: 'invalid_request_error',
          code: 'missing_required_field'
        }
      });
    }
    
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({
        error: {
          message: 'Missing required field: messages',
          type: 'invalid_request_error',
          code: 'missing_required_field'
        }
      });
    }
    
    // 验证模型
    const selectedModel = SUPPORTED_MODELS.find(m => m.id === model);
    if (!selectedModel) {
      return res.status(404).json({
        error: {
          message: `Model ${model} not found`,
          type: 'invalid_request_error',
          code: 'model_not_found'
        }
      });
    }
    
    // 准备火山引擎请求体
    const volcengineBody = {
      ModelName: selectedModel.volcengineModelName,
      ModelVersion: selectedModel.volcengineModelVersion,
      Type: 'pc',
      IsVlm: false,
      Messages: convertMessagesToVolcengine(messages),
      Options: '{}',
      UseBot: false,
      IsByteplus: false
    };
    
    // 检查API URL是否配置
    const apiUrl = process.env.VOLCENGINE_API_URL;
    if (!apiUrl) {
      return res.status(500).json({
        error: {
          message: 'VOLCENGINE_API_URL environment variable is not set',
          type: 'configuration_error',
          code: 'missing_api_url'
        }
      });
    }
    
    // 获取请求头（包含可用的VOLCENGINE_X_WEB_ID）
    let headers;
    let usedWebId;
    
    try {
      headers = generateRandomHeaders();
      usedWebId = headers['x-web-id'];
    } catch (error) {
      return res.status(500).json({
        error: {
          message: error.message,
          type: 'webid_error',
          code: 'no_available_webid'
        }
      });
    }
    
    // 发送请求到火山引擎
    let response;
    let requestSuccess = false;
    
    try {
      response = await axios({
        method: 'post',
        url: apiUrl,
        headers: headers,
        data: volcengineBody,
        responseType: stream ? 'stream' : 'json'
      });
      requestSuccess = true;
    } catch (error) {
      // 记录失败
      console.log(`API调用失败，记录VOLCENGINE_X_WEB_ID ${usedWebId.substring(0, 20)}... 的失败次数`);
      const idDeleted = webIdManager.recordFailure(usedWebId);
      
      if (idDeleted) {
        console.log(`VOLCENGINE_X_WEB_ID ${usedWebId.substring(0, 20)}... 已被自动删除`);
      }
      
      // 如果ID未被删除，尝试使用下一个ID
      if (!idDeleted) {
        try {
          // 获取下一个可用的ID
          const nextWebId = webIdManager.getNextAvailableId();
          if (nextWebId) {
            console.log(`尝试使用下一个VOLCENGINE_X_WEB_ID: ${nextWebId.substring(0, 20)}...`);
            
            // 更新请求头中的x-web-id
            headers['x-web-id'] = nextWebId;
            usedWebId = nextWebId;
            
            // 重试请求
            response = await axios({
              method: 'post',
              url: apiUrl,
              headers: headers,
              data: volcengineBody,
              responseType: stream ? 'stream' : 'json'
            });
            requestSuccess = true;
          } else {
            throw new Error('没有可用的VOLCENGINE_X_WEB_ID，请添加新的ID');
          }
        } catch (retryError) {
          console.error('重试请求失败:', retryError);
          throw retryError;
        }
      } else {
        throw new Error(`VOLCENGINE_X_WEB_ID ${usedWebId.substring(0, 20)}... 已被自动删除，请添加新的ID`);
      }
    }
    
    if (!stream) {
      // 非流式响应处理 - 收集流式响应并组合成完整响应
      let fullContent = '';
      let finalUsage = null;
      let finalId = null;
      let finalModel = null;
      let finalCreated = null;

      response.data.on('data', (chunk) => {
        const chunkStr = chunk.toString();
        const lines = chunkStr.split('\n');

        for (const line of lines) {
          if (line.startsWith('data:')) {
            const data = line.substring(5).trim();
            if (data === '[DONE]') {
              continue;
            }
            
            try {
              const volcengineData = JSON.parse(data);
              
              // 收集内容
              if (volcengineData.choices && volcengineData.choices.length > 0) {
                const choice = volcengineData.choices[0];
                if (choice.delta && choice.delta.content) {
                  fullContent += choice.delta.content;
                }
              }
              
              // 收集使用情况
              if (volcengineData.usage) {
                finalUsage = volcengineData.usage;
              }
              
              // 收集其他信息
              if (volcengineData.id) finalId = volcengineData.id;
              if (volcengineData.model) finalModel = volcengineData.model;
              if (volcengineData.created) finalCreated = volcengineData.created;
              
            } catch (e) {
              // 忽略JSON解析错误
            }
          }
        }
      });

      return new Promise((resolve, reject) => {
        response.data.on('end', () => {
          // 检查是否为空结果
          if (!fullContent || fullContent.trim() === '') {
            console.log(`API返回空结果，记录VOLCENGINE_X_WEB_ID ${usedWebId.substring(0, 20)}... 的失败次数`);
            const idDeleted = webIdManager.recordFailure(usedWebId);
            
            if (idDeleted) {
              console.log(`VOLCENGINE_X_WEB_ID ${usedWebId.substring(0, 20)}... 已被自动删除`);
            }
            
            res.status(500).json({
              error: {
                message: 'API返回空结果',
                type: 'empty_response_error',
                code: 'empty_response'
              }
            });
            resolve();
            return;
          }
          
          // 构造OpenAI格式的响应
          const openaiResponse = {
            id: finalId || 'chatcmpl-' + Date.now(),
            object: 'chat.completion',
            created: finalCreated || Math.floor(Date.now() / 1000),
            model: finalModel || model,
            choices: [{
              index: 0,
              message: {
                role: 'assistant',
                content: fullContent
              },
              finish_reason: 'stop'
            }],
            usage: finalUsage ? {
              prompt_tokens: finalUsage.prompt_tokens || 0,
              completion_tokens: finalUsage.completion_tokens || 0,
              total_tokens: finalUsage.total_tokens || 0,
              completion_tokens_details: {
                reasoning_tokens: finalUsage.completion_tokens_details?.reasoning_tokens || 0
              }
            } : {
              prompt_tokens: 0,
              completion_tokens: 0,
              total_tokens: 0,
              completion_tokens_details: {
                reasoning_tokens: 0
              }
            }
          };
          
          // 记录VOLCENGINE_X_WEB_ID的使用
          try {
            webIdManager.useId(usedWebId);
          } catch (error) {
            console.error('记录VOLCENGINE_X_WEB_ID使用失败:', error.message);
          }
          
          res.json(openaiResponse);
          resolve();
        });

        response.data.on('error', (error) => {
          console.error('非流式响应收集错误:', error);
          
          // 记录失败
          console.log(`API响应处理失败，记录VOLCENGINE_X_WEB_ID ${usedWebId.substring(0, 20)}... 的失败次数`);
          const idDeleted = webIdManager.recordFailure(usedWebId);
          
          if (idDeleted) {
            console.log(`VOLCENGINE_X_WEB_ID ${usedWebId.substring(0, 20)}... 已被自动删除`);
          }
          
          res.status(500).json({
            error: {
              message: 'Internal server error',
              type: 'server_error',
              code: 'internal_error'
            }
          });
          reject(error);
        });
      });
    } else {
      // 流式响应处理
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('Access-Control-Allow-Origin', '*');
      
      let hasContent = false;
      
      response.data.on('data', (chunk) => {
        const chunkStr = chunk.toString();
        const lines = chunkStr.split('\n');
        
        for (const line of lines) {
          if (line.startsWith('data:')) {
            const data = line.substring(5).trim();
            if (data === '[DONE]') {
              res.write(`data: [DONE]\n\n`);
            } else if (data) {
              const openaiFormat = convertVolcengineSSEToOpenAI(data);
              if (openaiFormat) {
                // 检查是否有实际内容
                if (openaiFormat.choices && openaiFormat.choices.length > 0 &&
                    openaiFormat.choices[0].delta && openaiFormat.choices[0].delta.content) {
                  hasContent = true;
                }
                res.write(`data: ${JSON.stringify(openaiFormat)}\n\n`);
              }
            }
          }
        }
      });
      
      response.data.on('end', () => {
        // 检查是否为空结果
        if (!hasContent) {
          console.log(`流式API返回空结果，记录VOLCENGINE_X_WEB_ID ${usedWebId.substring(0, 20)}... 的失败次数`);
          const idDeleted = webIdManager.recordFailure(usedWebId);
          
          if (idDeleted) {
            console.log(`VOLCENGINE_X_WEB_ID ${usedWebId.substring(0, 20)}... 已被自动删除`);
          }
          
          res.write(`data: ${JSON.stringify({
            error: {
              message: 'API返回空结果',
              type: 'empty_response_error',
              code: 'empty_response'
            }
          })}\n\n`);
          res.write(`data: [DONE]\n\n`);
          res.end();
          return;
        }
        
        // 记录VOLCENGINE_X_WEB_ID的使用
        try {
          webIdManager.useId(usedWebId);
        } catch (error) {
          console.error('记录VOLCENGINE_X_WEB_ID使用失败:', error.message);
        }
        
        res.write(`data: [DONE]\n\n`);
        res.end();
      });
      
      response.data.on('error', (error) => {
        console.error('流式响应错误:', error);
        
        // 记录失败
        console.log(`流式响应处理失败，记录VOLCENGINE_X_WEB_ID ${usedWebId.substring(0, 20)}... 的失败次数`);
        const idDeleted = webIdManager.recordFailure(usedWebId);
        
        if (idDeleted) {
          console.log(`VOLCENGINE_X_WEB_ID ${usedWebId.substring(0, 20)}... 已被自动删除`);
        }
        
        res.end();
      });
    }
    
  } catch (error) {
    console.error('聊天完成接口错误:', error);
    
    if (error.response) {
      // 火山引擎API错误
      return res.status(error.response.status).json({
        error: {
          message: error.response.data?.error || 'Upstream API error',
          type: 'upstream_error',
          code: 'upstream_api_error'
        }
      });
    } else {
      // 内部服务器错误
      return res.status(500).json({
        error: {
          message: 'Internal server error',
          type: 'server_error',
          code: 'internal_error'
        }
      });
    }
  }
});

// VOLCENGINE_X_WEB_ID 管理接口

// 获取所有ID列表
app.get('/api/webids', (req, res) => {
  try {
    const ids = webIdManager.getAllIds();
    res.json({
      success: true,
      data: ids
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// 添加新ID
app.post('/api/webids', (req, res) => {
  try {
    const { id } = req.body;
    
    if (!id) {
      return res.status(400).json({
        success: false,
        error: 'ID不能为空'
      });
    }
    
    webIdManager.addId(id);
    
    res.json({
      success: true,
      message: 'ID添加成功'
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

// 批量导入ID
app.post('/api/webids/batch', (req, res) => {
  try {
    const { ids } = req.body;
    
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'ID列表不能为空'
      });
    }
    
    const result = webIdManager.addIds(ids);
    
    res.json({
      success: true,
      message: `批量导入完成，成功添加 ${result.addedIds.length} 个ID`,
      data: {
        addedCount: result.addedIds.length,
        duplicateCount: result.duplicateIds.length,
        invalidCount: result.invalidIds.length,
        duplicates: result.duplicateIds,
        invalids: result.invalidIds
      }
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

// 删除ID
app.delete('/api/webids', (req, res) => {
  try {
    const { id } = req.body;
    
    if (!id) {
      return res.status(400).json({
        success: false,
        error: 'ID不能为空'
      });
    }
    
    webIdManager.removeId(id);
    
    res.json({
      success: true,
      message: 'ID删除成功'
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

// 重置ID使用计数
app.post('/api/webids/reset', (req, res) => {
  try {
    const { id } = req.body;
    
    if (!id) {
      return res.status(400).json({
        success: false,
        error: 'ID不能为空'
      });
    }
    
    webIdManager.resetId(id);
    
    res.json({
      success: true,
      message: 'ID重置成功'
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

// 获取ID统计信息
app.get('/api/webids/stats', (req, res) => {
  try {
    const stats = webIdManager.getStats();
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// 设置最大使用次数
app.post('/api/webids/config', (req, res) => {
  try {
    const { maxUsage } = req.body;
    
    if (typeof maxUsage !== 'number' || maxUsage <= 0) {
      return res.status(400).json({
        success: false,
        error: '最大使用次数必须是正数'
      });
    }
    
    webIdManager.setMaxUsage(maxUsage);
    
    res.json({
      success: true,
      message: `最大使用次数已设置为 ${maxUsage}`
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error.message
    });
  }
});

// 手动保存数据
app.post('/api/webids/save', async (req, res) => {
  try {
    await webIdManager.saveData();
    res.json({
      success: true,
      message: '数据保存成功'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// 批量导出ID
app.get('/api/webids/export', (req, res) => {
  try {
    const {
      includeInactive = 'true',
      includeStats = 'false',
      format = 'json'
    } = req.query;

    // 转换查询参数
    const options = {
      includeInactive: includeInactive === 'true',
      includeStats: includeStats === 'true',
      format
    };

    // 验证格式参数
    if (!['json', 'csv', 'txt'].includes(format)) {
      return res.status(400).json({
        success: false,
        error: '不支持的导出格式，支持的格式: json, csv, txt'
      });
    }

    // 导出数据
    const exportData = webIdManager.exportIds(options);

    // 根据格式设置响应头
    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="webids-export.json"');
    } else if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="webids-export.csv"');
    } else if (format === 'txt') {
      res.setHeader('Content-Type', 'text/plain');
      res.setHeader('Content-Disposition', 'attachment; filename="webids-export.txt"');
    }

    res.send(exportData);
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Web管理界面主页
app.get('/', (req, res) => {
  res.sendFile(__dirname + '/public/index.html');
});

// 健康检查接口
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 启动服务器
const server = app.listen(PORT, () => {
  console.log(`2API服务器运行在端口 ${PORT}`);
  console.log(`支持的模型: ${SUPPORTED_MODELS.map(m => m.id).join(', ')}`);
  
  // 检查环境变量
  if (!process.env.VOLCENGINE_API_URL) {
    console.warn('⚠️  警告: VOLCENGINE_API_URL 环境变量未设置');
    console.warn('请创建 .env 文件并设置火山引擎 API 配置');
  }
  
  if (!process.env.VOLCENGINE_X_WEB_ID) {
    console.warn('⚠️  警告: VOLCENGINE_X_WEB_ID 环境变量未设置');
  }
  
  if (!process.env.VOLCENGINE_AUTHORIZATION) {
    console.warn('⚠️  警告: VOLCENGINE_AUTHORIZATION 环境变量未设置');
  }
  
  if (process.env.VOLCENGINE_API_URL && process.env.VOLCENGINE_X_WEB_ID && process.env.VOLCENGINE_AUTHORIZATION) {
    console.log('✅ 所有必需的环境变量已配置');
  }
});

// 优雅关闭服务器
const gracefulShutdown = async (signal) => {
  console.log(`接收到 ${signal} 信号，开始优雅关闭服务器...`);
  
  // 停止接受新连接
  server.close(async () => {
    console.log('服务器已停止接受新连接');
    
    try {
      // 保存WebId数据
      if (webIdManager && typeof webIdManager.saveData === 'function') {
        console.log('正在保存WebId数据...');
        await webIdManager.saveData();
        console.log('WebId数据保存完成');
      }
      
      console.log('服务器已完全关闭');
      process.exit(0);
    } catch (error) {
      console.error('关闭服务器时出错:', error);
      process.exit(1);
    }
  });
  
  // 如果30秒内没有关闭，强制退出
  setTimeout(() => {
    console.error('强制关闭服务器');
    process.exit(1);
  }, 30000);
};

// 监听关闭信号
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// 处理未捕获的异常
process.on('uncaughtException', (error) => {
  console.error('未捕获的异常:', error);
  gracefulShutdown('uncaughtException');
});

// 处理未处理的Promise拒绝
process.on('unhandledRejection', (reason, promise) => {
  console.error('未处理的Promise拒绝:', reason);
  gracefulShutdown('unhandledRejection');
});

module.exports = app;