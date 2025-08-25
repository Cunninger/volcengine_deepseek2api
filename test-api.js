const axios = require('axios');

// 配置
const BASE_URL = 'http://localhost:3000';
const API_KEY = 'test-api-key'; // 这里可以设置你的API密钥

// 测试获取模型列表
async function testModels() {
  try {
    console.log('测试获取模型列表...');
    const response = await axios.get(`${BASE_URL}/v1/models`, {
      headers: {
        'Authorization': `Bearer ${API_KEY}`
      }
    });
    
    console.log('✅ 模型列表获取成功:');
    console.log(JSON.stringify(response.data, null, 2));
    return true;
  } catch (error) {
    console.error('❌ 模型列表获取失败:', error.message);
    return false;
  }
}

// 测试聊天完成接口（非流式）
async function testChatCompletion() {
  try {
    console.log('\n测试聊天完成接口（非流式）...');
    const response = await axios.post(`${BASE_URL}/v1/chat/completions`, {
      model: 'deepseek-v3-1',
      messages: [
        {
          role: 'user',
          content: '你好，请简单介绍一下你自己'
        }
      ],
      stream: false
    }, {
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'Content-Type': 'application/json'
      }
    });
    
    console.log('✅ 聊天完成接口测试成功:');
    console.log(JSON.stringify(response.data, null, 2));
    return true;
  } catch (error) {
    console.error('❌ 聊天完成接口测试失败:', error.message);
    if (error.response) {
      console.error('错误详情:', error.response.data);
    }
    return false;
  }
}

// 测试聊天完成接口（流式）
async function testStreamingChatCompletion() {
  try {
    console.log('\n测试聊天完成接口（流式）...');
    const response = await axios.post(`${BASE_URL}/v1/chat/completions`, {
      model: 'deepseek-v3-1',
      messages: [
        {
          role: 'user',
          content: '你好，请用一句话介绍你自己'
        }
      ],
      stream: true
    }, {
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'Content-Type': 'application/json'
      },
      responseType: 'stream'
    });
    
    console.log('✅ 流式聊天接口测试成功，开始接收流式数据:');
    
    return new Promise((resolve, reject) => {
      let dataReceived = false;
      
      response.data.on('data', (chunk) => {
        dataReceived = true;
        const chunkStr = chunk.toString();
        console.log(chunkStr);
      });
      
      response.data.on('end', () => {
        if (dataReceived) {
          console.log('✅ 流式数据接收完成');
          resolve(true);
        } else {
          console.error('❌ 未接收到流式数据');
          resolve(false);
        }
      });
      
      response.data.on('error', (error) => {
        console.error('❌ 流式数据接收错误:', error.message);
        reject(error);
      });
    });
  } catch (error) {
    console.error('❌ 流式聊天接口测试失败:', error.message);
    if (error.response) {
      console.error('错误详情:', error.response.data);
    }
    return false;
  }
}

// 测试健康检查接口
async function testHealth() {
  try {
    console.log('\n测试健康检查接口...');
    const response = await axios.get(`${BASE_URL}/health`);
    
    console.log('✅ 健康检查接口测试成功:');
    console.log(JSON.stringify(response.data, null, 2));
    return true;
  } catch (error) {
    console.error('❌ 健康检查接口测试失败:', error.message);
    return false;
  }
}

// 主测试函数
async function runTests() {
  console.log('🚀 开始测试 2API 服务...\n');
  
  const results = {
    health: await testHealth(),
    models: await testModels(),
    chat: await testChatCompletion(),
    streaming: await testStreamingChatCompletion()
  };
  
  console.log('\n📊 测试结果汇总:');
  console.log('================');
  console.log(`健康检查: ${results.health ? '✅ 通过' : '❌ 失败'}`);
  console.log(`模型列表: ${results.models ? '✅ 通过' : '❌ 失败'}`);
  console.log(`聊天接口: ${results.chat ? '✅ 通过' : '❌ 失败'}`);
  console.log(`流式接口: ${results.streaming ? '✅ 通过' : '❌ 失败'}`);
  
  const allPassed = Object.values(results).every(result => result === true);
  console.log('\n================');
  console.log(allPassed ? '🎉 所有测试通过！' : '⚠️  部分测试失败，请检查配置和网络连接。');
}

// 运行测试
if (require.main === module) {
  runTests().catch(console.error);
}

module.exports = {
  testModels,
  testChatCompletion,
  testStreamingChatCompletion,
  testHealth,
  runTests
};