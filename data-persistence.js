const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * 数据持久化管理器
 * 负责将WebIdManager的数据安全地保存到本地文件，并在启动时加载
 */
class DataPersistence {
  constructor(options = {}) {
    this.dataDir = options.dataDir || path.join(__dirname, 'data');
    this.dataFile = options.dataFile || path.join(this.dataDir, 'webids.json');
    this.backupDir = options.backupDir || path.join(this.dataDir, 'backups');
    this.maxBackups = options.maxBackups || 5;
    this.autoSaveInterval = options.autoSaveInterval || 5 * 60 * 1000; // 5分钟
    
    // 自动保存定时器
    this.autoSaveTimer = null;
    
    // 初始化目录
    this._ensureDirectories();
    
    // 监听进程退出信号
    this._setupExitHandlers();
  }

  /**
   * 确保数据目录存在
   */
  _ensureDirectories() {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
    
    if (!fs.existsSync(this.backupDir)) {
      fs.mkdirSync(this.backupDir, { recursive: true });
    }
  }

  /**
   * 设置进程退出处理器
   */
  _setupExitHandlers() {
    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT'];
    
    signals.forEach(signal => {
      process.on(signal, () => {
        console.log(`接收到 ${signal} 信号，正在保存数据...`);
        this.saveData().then(() => {
          console.log('数据保存完成，进程退出');
          process.exit(0);
        }).catch(error => {
          console.error('数据保存失败:', error);
          process.exit(1);
        });
      });
    });

    // 处理未捕获的异常
    process.on('uncaughtException', (error) => {
      console.error('未捕获的异常:', error);
      this.saveData().then(() => {
        console.log('异常情况下数据已保存');
        process.exit(1);
      }).catch(err => {
        console.error('异常情况下数据保存失败:', err);
        process.exit(1);
      });
    });
  }


  /**
   * 创建备份文件
   * @param {Object} data 要备份的数据
   */
  async _createBackup(data) {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFile = path.join(this.backupDir, `webids-${timestamp}.json`);
      
      // 写入备份文件
      await fs.promises.writeFile(backupFile, JSON.stringify(data, null, 2));
      
      // 清理旧备份
      const backups = await fs.promises.readdir(this.backupDir);
      const backupFiles = backups
        .filter(file => file.startsWith('webids-') && file.endsWith('.json'))
        .map(file => ({
          file,
          path: path.join(this.backupDir, file),
          stat: fs.statSync(path.join(this.backupDir, file))
        }))
        .sort((a, b) => b.stat.mtime - a.stat.mtime);
      
      // 删除超过最大数量的备份
      if (backupFiles.length > this.maxBackups) {
        const toDelete = backupFiles.slice(this.maxBackups);
        await Promise.all(toDelete.map(item => fs.promises.unlink(item.path)));
      }
    } catch (error) {
      console.error('创建备份失败:', error);
    }
  }

  /**
   * 加载数据
   * @returns {Promise<Object>} 加载的数据
   */
  async loadData() {
    try {
      // 检查数据文件是否存在
      if (!fs.existsSync(this.dataFile)) {
        // 返回默认数据结构
        return {
          version: '1.0',
          timestamp: new Date().toISOString(),
          maxUsage: 10, // 默认值，WebIdManager可能会覆盖这个值
          idPool: {}
        };
      }
      
      // 读取数据文件
      const dataStr = await fs.promises.readFile(this.dataFile, 'utf8');
      const data = JSON.parse(dataStr);
      
      // 验证数据结构
      if (!data.version || !data.idPool) {
        throw new Error('数据格式无效');
      }
      
      console.log(`成功加载数据，包含 ${Object.keys(data.idPool).length} 个WebID`);
      return data;
    } catch (error) {
      console.error('加载数据失败:', error);
      
      // 尝试从备份恢复
      try {
        const backups = await fs.promises.readdir(this.backupDir);
        const backupFiles = backups
          .filter(file => file.startsWith('webids-') && file.endsWith('.json'))
          .map(file => ({
            file,
            path: path.join(this.backupDir, file),
            stat: fs.statSync(path.join(this.backupDir, file))
          }))
          .sort((a, b) => b.stat.mtime - a.stat.mtime);
        
        if (backupFiles.length > 0) {
          const latestBackup = backupFiles[0];
          console.log(`尝试从备份恢复: ${latestBackup.file}`);
          
          const backupDataStr = await fs.promises.readFile(latestBackup.path, 'utf8');
          const backupData = JSON.parse(backupDataStr);
          
          // 验证备份数据结构
          if (!backupData.version || !backupData.idPool) {
            console.error('备份数据格式无效，跳过此备份');
            throw new Error('备份数据格式无效');
          }
          
          console.log('从备份恢复成功');
          
          // 尝试修复主数据文件
          try {
            await fs.promises.writeFile(this.dataFile, JSON.stringify(backupData, null, 2));
            console.log('已从备份修复主数据文件');
          } catch (repairError) {
            console.error('修复主数据文件失败:', repairError);
          }
          
          return backupData;
        }
      } catch (backupError) {
        console.error('从备份恢复失败:', backupError);
      }
      
      // 尝试查找临时文件并恢复
      try {
        const tempFiles = await fs.promises.readdir(this.dataDir);
        const tempDataFiles = tempFiles
          .filter(file => file.startsWith('webids-') && file.endsWith('.tmp'))
          .map(file => ({
            file,
            path: path.join(this.dataDir, file),
            stat: fs.statSync(path.join(this.dataDir, file))
          }))
          .sort((a, b) => b.stat.mtime - a.stat.mtime);
        
        if (tempDataFiles.length > 0) {
          const latestTempFile = tempDataFiles[0];
          console.log(`尝试从临时文件恢复: ${latestTempFile.file}`);
          
          const tempDataStr = await fs.promises.readFile(latestTempFile.path, 'utf8');
          const tempData = JSON.parse(tempDataStr);
          
          // 验证临时数据结构
          if (!tempData.version || !tempData.idPool) {
            console.error('临时数据格式无效，跳过此文件');
            throw new Error('临时数据格式无效');
          }
          
          console.log('从临时文件恢复成功');
          
          // 尝试修复主数据文件
          try {
            await fs.promises.writeFile(this.dataFile, JSON.stringify(tempData, null, 2));
            console.log('已从临时文件修复主数据文件');
            
            // 清理临时文件
            await fs.promises.unlink(latestTempFile.path);
            console.log('已清理临时文件');
          } catch (repairError) {
            console.error('修复主数据文件失败:', repairError);
          }
          
          return tempData;
        }
      } catch (tempError) {
        console.error('从临时文件恢复失败:', tempError);
      }
      
      // 如果所有恢复方法都失败，返回默认数据结构
      console.warn('所有数据恢复方法都失败，使用默认数据结构');
      return {
        version: '1.0',
        timestamp: new Date().toISOString(),
        maxUsage: 10,
        idPool: {}
      };
    }
  }

  /**
   * 保存数据
   * @param {Object} data 要保存的数据
   * @returns {Promise<void>}
   */
  async saveData(data) {
    try {
      // 更新时间戳
      const dataToSave = {
        ...data,
        timestamp: new Date().toISOString()
      };
      
      // 创建临时文件
      const tempFile = path.join(this.dataDir, `webids-${Date.now()}.tmp`);
      await fs.promises.writeFile(tempFile, JSON.stringify(dataToSave, null, 2));
      
      // 创建备份
      await this._createBackup(dataToSave);
      
      // 原子性替换原文件
      await fs.promises.rename(tempFile, this.dataFile);
      
      console.log('数据保存成功');
    } catch (error) {
      console.error('保存数据失败:', error);
      throw error;
    }
  }

  /**
   * 启动自动保存
   * @param {Function} getDataFn 获取数据的函数
   */
  startAutoSave(getDataFn) {
    if (this.autoSaveTimer) {
      clearInterval(this.autoSaveTimer);
    }
    
    this.autoSaveTimer = setInterval(async () => {
      try {
        const data = getDataFn();
        await this.saveData(data);
      } catch (error) {
        console.error('自动保存失败:', error);
      }
    }, this.autoSaveInterval);
    
    console.log(`自动保存已启动，间隔: ${this.autoSaveInterval / 1000} 秒`);
  }

  /**
   * 停止自动保存
   */
  stopAutoSave() {
    if (this.autoSaveTimer) {
      clearInterval(this.autoSaveTimer);
      this.autoSaveTimer = null;
      console.log('自动保存已停止');
    }
  }

}

module.exports = DataPersistence;