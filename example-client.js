const axios = require('axios');

// 配置
const BASE_URL = 'http://localhost:3000';
const API_KEY = 'your-api-key'; // 替换为你的API密钥

// 创建OpenAI兼容的客户端
class OpenAIClient {
  constructor(baseURL, apiKey) {
    this.baseURL = baseURL;
    this.apiKey = apiKey;
    this.client = axios.create({
      baseURL: this.baseURL,
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      }
    });
  }

  // 获取模型列表
  async getModels() {
    try {
      const response = await this.client.get('/v1/models');
      return response.data;
    } catch (error) {
      throw new Error(`获取模型列表失败: ${error.message}`);
    }
  }

  // 聊天完成（非流式）
  async chatCompletion(params) {
    try {
      const response = await this.client.post('/v1/chat/completions', {
        ...params,
        stream: false
      });
      return response.data;
    } catch (error) {
      throw new Error(`聊天完成失败: ${error.message}`);
    }
  }

  // 聊天完成（流式）
  async chatCompletionStream(params, onMessage, onError, onComplete) {
    try {
      const response = await this.client.post('/v1/chat/completions', {
        ...params,
        stream: true
      }, {
        responseType: 'stream'
      });

      let buffer = '';
      
      response.data.on('data', (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop(); // 保留最后一个不完整的行

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.substring(6).trim();
            if (data === '[DONE]') {
              if (onComplete) onComplete();
              return;
            }
            
            try {
              const parsed = JSON.parse(data);
              if (onMessage) onMessage(parsed);
            } catch (e) {
              // 忽略JSON解析错误
            }
          }
        }
      });

      response.data.on('end', () => {
        if (onComplete) onComplete();
      });

      response.data.on('error', (error) => {
        if (onError) onError(error);
      });
    } catch (error) {
      if (onError) onError(error);
    }
  }
}

// 使用示例
async function main() {
  const client = new OpenAIClient(BASE_URL, API_KEY);

  try {
    console.log('🚀 开始示例演示...\n');

    // 1. 获取模型列表
    console.log('1. 获取模型列表...');
    const models = await client.getModels();
    console.log('可用模型:');
    models.data.forEach(model => {
      console.log(`  - ${model.id} (${model.owned_by})`);
    });
    console.log('');

    // 2. 流式聊天示例
    console.log('2. 流式聊天示例...');
    console.log('用户: 你好，请简单介绍一下你自己');
    console.log('助手: ');
    
    await client.chatCompletionStream(
      {
        model: 'deepseek-v3-1',
        messages: [
          {
            role: 'user',
            content: '你好，请简单介绍一下你自己'
          }
        ]
      },
      (message) => {
        // 处理流式消息
        if (message.choices && message.choices.length > 0) {
          const delta = message.choices[0].delta;
          if (delta.content) {
            process.stdout.write(delta.content);
          }
        }
      },
      (error) => {
        console.error('流式聊天错误:', error.message);
      },
      () => {
        console.log('\n');
      }
    );

    // 3. 多轮对话示例
    console.log('3. 多轮对话示例...');
    console.log('用户: 什么是人工智能？');
    console.log('助手: ');
    
    let assistantResponse = '';
    await client.chatCompletionStream(
      {
        model: 'deepseek-v3-1',
        messages: [
          {
            role: 'user',
            content: '什么是人工智能？'
          }
        ]
      },
      (message) => {
        if (message.choices && message.choices.length > 0) {
          const delta = message.choices[0].delta;
          if (delta.content) {
            assistantResponse += delta.content;
            process.stdout.write(delta.content);
          }
        }
      },
      (error) => {
        console.error('多轮对话错误:', error.message);
      },
      () => {
        console.log('\n');
      }
    );

    // 4. 带上下文的对话
    console.log('4. 带上下文的对话...');
    console.log('用户: 能详细解释一下吗？');
    console.log('助手: ');
    
    await client.chatCompletionStream(
      {
        model: 'deepseek-v3-1',
        messages: [
          {
            role: 'user',
            content: '什么是人工智能？'
          },
          {
            role: 'assistant',
            content: assistantResponse
          },
          {
            role: 'user',
            content: '能详细解释一下吗？'
          }
        ]
      },
      (message) => {
        if (message.choices && message.choices.length > 0) {
          const delta = message.choices[0].delta;
          if (delta.content) {
            process.stdout.write(delta.content);
          }
        }
      },
      (error) => {
        console.error('上下文对话错误:', error.message);
      },
      () => {
        console.log('\n');
      }
    );

    console.log('✅ 示例演示完成！');
    
  } catch (error) {
    console.error('❌ 示例运行失败:', error.message);
  }
}

// 如果直接运行此文件，则执行示例
if (require.main === module) {
  main().catch(console.error);
}

module.exports = OpenAIClient;