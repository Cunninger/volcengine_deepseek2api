// VOLCENGINE_X_WEB_ID 管理器
const DataPersistence = require('./data-persistence');

class WebIdManager {
  constructor(options = {}) {
    // 初始化ID池
    this.idPool = new Map();
    
    // 最大使用次数
    this.maxUsage = options.maxUsage || 10;
    
    // 初始化持久化管理器
    this.persistence = new DataPersistence(options.persistence);
    
    // 标记是否已加载持久化数据
    this.persistenceLoaded = false;
    
    // 加载数据
    this.loadPersistedData().then(() => {
      // 从环境变量加载初始ID（仅在持久化数据为空时）
      if (!this.persistenceLoaded || this.idPool.size === 0) {
        this.loadInitialId();
      }
      
      // 启动自动保存
      this.persistence.startAutoSave(() => this.getDataForPersistence());
      
      console.log(`WebIdManager初始化完成，共加载 ${this.idPool.size} 个ID`);
    }).catch(error => {
      console.error('加载持久化数据失败:', error);
      // 从环境变量加载初始ID作为后备
      this.loadInitialId();
    });
  }

  // 从环境变量加载初始ID
  loadInitialId() {
    const initialId = process.env.VOLCENGINE_X_WEB_ID;
    if (initialId) {
      this.addId(initialId);
      console.log('已加载初始VOLCENGINE_X_WEB_ID');
    }
  }

  // 加载持久化数据
  async loadPersistedData() {
    try {
      const data = await this.persistence.loadData();
      
      // 设置最大使用次数
      if (data.maxUsage && typeof data.maxUsage === 'number' && data.maxUsage > 0) {
        this.maxUsage = data.maxUsage;
        console.log(`已加载最大使用次数设置: ${this.maxUsage}`);
      }
      
      // 加载ID池
      if (data.idPool && typeof data.idPool === 'object') {
        // 清空现有ID池
        this.idPool.clear();
        
        // 加载每个ID
        for (const [id, idInfo] of Object.entries(data.idPool)) {
          this.idPool.set(id, {
            ...idInfo,
            // 确保所有必要字段存在
            id: id,
            usageCount: idInfo.usageCount || 0,
            consecutiveFailures: idInfo.consecutiveFailures || 0,
            isActive: idInfo.isActive !== false
          });
        }
        
        this.persistenceLoaded = true;
        console.log(`已从持久化存储加载 ${this.idPool.size} 个ID`);
      }
    } catch (error) {
      console.error('加载持久化数据失败:', error);
      throw error;
    }
  }

  // 获取用于持久化的数据
  getDataForPersistence() {
    const idPoolObj = {};
    
    // 将Map转换为普通对象
    for (const [id, idInfo] of this.idPool) {
      idPoolObj[id] = { ...idInfo };
    }
    
    return {
      version: '1.0',
      maxUsage: this.maxUsage,
      idPool: idPoolObj
    };
  }

  // 手动保存数据
  async saveData() {
    try {
      const data = this.getDataForPersistence();
      await this.persistence.saveData(data);
      console.log('数据已手动保存');
    } catch (error) {
      console.error('手动保存数据失败:', error);
      throw error;
    }
  }

  // 触发保存（防抖）
  _triggerSave() {
    // 清除之前的定时器
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
    }
    
    // 设置新的定时器，1秒后执行保存
    this._saveTimer = setTimeout(async () => {
      try {
        await this.saveData();
      } catch (error) {
        console.error('自动保存失败:', error);
      }
    }, 1000);
  }

  // 添加新的ID到池中
  addId(id) {
    if (!id) {
      throw new Error('ID不能为空');
    }
    
    if (this.idPool.has(id)) {
      throw new Error('ID已存在');
    }
    
    this.idPool.set(id, {
      id: id,
      usageCount: 0,
      consecutiveFailures: 0,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      isActive: true
    });
    
    console.log(`已添加新的VOLCENGINE_X_WEB_ID: ${id.substring(0, 20)}...`);
    
    // 触发保存
    this._triggerSave();
  }

  // 获取可用的ID
  getAvailableId() {
    // 查找可用的ID（使用次数未达到上限）
    for (const [id, info] of this.idPool) {
      if (info.isActive && info.usageCount < this.maxUsage) {
        return id;
      }
    }
    
    // 如果没有可用的ID，返回null
    return null;
  }

  // 使用ID并增加计数
  useId(id) {
    if (!this.idPool.has(id)) {
      throw new Error('ID不存在');
    }
    
    const idInfo = this.idPool.get(id);
    
    // 检查是否已达到最大使用次数
    if (idInfo.usageCount >= this.maxUsage) {
      throw new Error('ID已达到最大使用次数');
    }
    
    // 增加使用计数
    idInfo.usageCount++;
    idInfo.consecutiveFailures = 0; // 重置连续失败计数
    idInfo.lastUsedAt = new Date().toISOString();
    
    // 如果达到最大使用次数，标记为非活跃
    if (idInfo.usageCount >= this.maxUsage) {
      idInfo.isActive = false;
      console.log(`VOLCENGINE_X_WEB_ID ${id.substring(0, 20)}... 已达到最大使用次数，已停用`);
    }
    
    // 触发保存
    this._triggerSave();
    
    return idInfo;
  }

  // 获取ID信息
  getIdInfo(id) {
    if (!this.idPool.has(id)) {
      throw new Error('ID不存在');
    }
    
    return this.idPool.get(id);
  }

  // 获取所有ID信息
  getAllIds() {
    return Array.from(this.idPool.values()).map(info => ({
      ...info,
      remainingUsage: this.maxUsage - info.usageCount
    }));
  }

  // 删除ID
  removeId(id) {
    if (!this.idPool.has(id)) {
      throw new Error('ID不存在');
    }
    
    this.idPool.delete(id);
    console.log(`已删除VOLCENGINE_X_WEB_ID: ${id.substring(0, 20)}...`);
    
    // 触发保存
    this._triggerSave();
  }

  // 重置ID使用计数
  resetId(id) {
    if (!this.idPool.has(id)) {
      throw new Error('ID不存在');
    }
    
    const idInfo = this.idPool.get(id);
    idInfo.usageCount = 0;
    idInfo.consecutiveFailures = 0;
    idInfo.isActive = true;
    idInfo.lastUsedAt = null;
    
    console.log(`已重置VOLCENGINE_X_WEB_ID: ${id.substring(0, 20)}...`);
    
    // 触发保存
    this._triggerSave();
  }

  // 获取使用统计
  getStats() {
    const totalIds = this.idPool.size;
    const activeIds = Array.from(this.idPool.values()).filter(info => info.isActive).length;
    const exhaustedIds = totalIds - activeIds;
    
    const totalUsage = Array.from(this.idPool.values()).reduce((sum, info) => sum + info.usageCount, 0);
    const maxPossibleUsage = totalIds * this.maxUsage;
    const usagePercentage = maxPossibleUsage > 0 ? (totalUsage / maxPossibleUsage * 100).toFixed(2) : 0;
    
    return {
      totalIds,
      activeIds,
      exhaustedIds,
      totalUsage,
      maxPossibleUsage,
      usagePercentage: `${usagePercentage}%`,
      maxUsagePerId: this.maxUsage
    };
  }

  // 设置最大使用次数
  setMaxUsage(maxUsage) {
    if (typeof maxUsage !== 'number' || maxUsage <= 0) {
      throw new Error('最大使用次数必须是正数');
    }
    
    this.maxUsage = maxUsage;
    console.log(`已设置最大使用次数为: ${maxUsage}`);
    
    // 重新检查所有ID的状态
    for (const [id, info] of this.idPool) {
      if (info.usageCount >= this.maxUsage) {
        info.isActive = false;
      } else {
        info.isActive = true;
      }
      
      // 触发保存
      this._triggerSave();
    }
  }

  // 记录ID调用失败
  recordFailure(id) {
    if (!this.idPool.has(id)) {
      throw new Error('ID不存在');
    }
    
    const idInfo = this.idPool.get(id);
    idInfo.consecutiveFailures++;
    
    console.log(`VOLCENGINE_X_WEB_ID ${id.substring(0, 20)}... 连续失败次数: ${idInfo.consecutiveFailures}`);
    
    // 如果连续失败2次，自动删除
    if (idInfo.consecutiveFailures >= 2) {
      console.log(`VOLCENGINE_X_WEB_ID ${id.substring(0, 20)}... 连续失败2次，自动删除`);
      this.idPool.delete(id);
      
      // 触发保存
      this._triggerSave();
      
      return true; // 返回true表示ID已被删除
    }
    
    // 触发保存
    this._triggerSave();
    
    return false; // 返回false表示ID未被删除
  }

  // 获取下一个可用的ID（跳过连续失败的ID）
  getNextAvailableId() {
    // 查找可用的ID（使用次数未达到上限且未被连续失败标记）
    for (const [id, info] of this.idPool) {
      if (info.isActive && info.usageCount < this.maxUsage && info.consecutiveFailures < 2) {
        return id;
      }
    }
    
    // 如果没有可用的ID，返回null
    return null;
  }

  // 批量导入ID
  addIds(ids) {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new Error('ID列表不能为空');
    }
    
    const addedIds = [];
    const duplicateIds = [];
    const invalidIds = [];
    
    ids.forEach(id => {
      if (!id || typeof id !== 'string' || id.trim() === '') {
        invalidIds.push(id);
        return;
      }
      
      const trimmedId = id.trim();
      
      if (this.idPool.has(trimmedId)) {
        duplicateIds.push(trimmedId);
        return;
      }
      
      this.idPool.set(trimmedId, {
        id: trimmedId,
        usageCount: 0,
        consecutiveFailures: 0,
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
        isActive: true
      });
      
      addedIds.push(trimmedId);
    });
    
    if (addedIds.length > 0) {
      console.log(`已批量添加 ${addedIds.length} 个VOLCENGINE_X_WEB_ID`);
    }
    
    // 触发保存
    if (addedIds.length > 0) {
      this._triggerSave();
    }
    
    return {
      addedIds,
      duplicateIds,
      invalidIds
    };
  }

  // 导出ID
  exportIds(options = {}) {
    const {
      includeInactive = true,
      includeStats = false,
      format = 'json' // json, csv, txt
    } = options;

    let ids = Array.from(this.idPool.values());
    
    // 过滤非活跃ID
    if (!includeInactive) {
      ids = ids.filter(id => id.isActive);
    }

    if (format === 'json') {
      // JSON格式导出
      if (includeStats) {
        return {
          exportTime: new Date().toISOString(),
          maxUsage: this.maxUsage,
          totalIds: ids.length,
          ids: ids.map(id => ({
            id: id.id,
            usageCount: id.usageCount,
            consecutiveFailures: id.consecutiveFailures,
            isActive: id.isActive,
            createdAt: id.createdAt,
            lastUsedAt: id.lastUsedAt,
            remainingUsage: this.maxUsage - id.usageCount
          }))
        };
      } else {
        return ids.map(id => id.id);
      }
    } else if (format === 'csv') {
      // CSV格式导出
      const headers = includeStats
        ? 'ID,Usage Count,Consecutive Failures,Is Active,Created At,Last Used At,Remaining Usage\n'
        : 'ID\n';
      
      const rows = ids.map(id => {
        if (includeStats) {
          return `${id.id},${id.usageCount},${id.consecutiveFailures},${id.isActive},${id.createdAt},${id.lastUsedAt || ''},${this.maxUsage - id.usageCount}\n`;
        } else {
          return `${id.id}\n`;
        }
      }).join('');
      
      return headers + rows;
    } else if (format === 'txt') {
      // 纯文本格式导出，每行一个ID
      return ids.map(id => id.id).join('\n');
    } else {
      throw new Error(`不支持的导出格式: ${format}`);
    }
  }
}

// 创建单例实例
const webIdManager = new WebIdManager();

module.exports = webIdManager;