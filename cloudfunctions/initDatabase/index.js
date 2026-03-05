// 云函数入口文件
const cloud = require('wx-server-sdk')

// 初始化云开发环境
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  try {
    console.log('开始初始化数据库集合...')
    
    // 1. 创建 users 集合
    console.log('创建 users 集合...')
    await db.collection('users').add({
      data: {
        name: '默认教练',
        role: 'coach',
        avatarUrl: '',
        createdAt: new Date()
      }
    }).catch(err => {
      if (err.errCode === -502005) {
        console.log('users 集合已存在')
      } else {
        console.log('创建默认教练失败:', err)
      }
    })
    
    // 2. 创建 checkins 集合
    console.log('创建 checkins 集合...')
    await db.collection('checkins').add({
      data: {
        status: 'completed',
        location: '训练场地',
        notes: '测试打卡',
        createdAt: new Date()
      }
    }).catch(err => {
      if (err.errCode === -502005) {
        console.log('checkins 集合已存在')
      } else {
        console.log('创建测试打卡失败:', err)
      }
    })
    
    // 3. 创建 courses 集合
    console.log('创建 courses 集合...')
    await db.collection('courses').add({
      data: {
        title: '轮滑基础入门课程',
        description: '适合零基础学员，学习基础站立、滑行、转弯和刹车等基本技巧。',
        price: 800,
        startTime: new Date('2026-03-01'),
        endTime: new Date('2026-04-12'),
        status: 'active',
        category: '基础课程',
        createdAt: new Date()
      }
    }).catch(err => {
      if (err.errCode === -502005) {
        console.log('courses 集合已存在')
      } else {
        console.log('创建测试课程失败:', err)
      }
    })
    
    // 4. 创建 community_posts 集合（默认欢迎帖仅保留一条）
    console.log('创建 community_posts 集合...')
    const welcomeTitle = '欢迎来到轮滑社区'
    const welcomeTag = '公告'
    const welcomeRes = await db.collection('community_posts')
      .where({
        title: welcomeTitle,
        tag: welcomeTag
      })
      .limit(1)
      .get()
      .catch(() => ({ data: [] }))

    if (!welcomeRes.data || welcomeRes.data.length === 0) {
      await db.collection('community_posts').add({
        data: {
          title: welcomeTitle,
          content: '这是一个测试帖子，欢迎大家在这里交流轮滑技巧和经验。',
          author: {
            name: '系统',
            avatarUrl: ''
          },
          tag: welcomeTag,
          status: 'active',
          likes: 0,
          comments: 0,
          views: 0,
          createdAt: new Date()
        }
      }).catch(err => {
        if (err.errCode === -502005) {
          console.log('community_posts 集合已存在')
        } else {
          console.log('创建测试帖子失败:', err)
        }
      })
    } else {
      console.log('community_posts 默认欢迎帖已存在，跳过创建')
    }
    
    // 5. 创建 activities 集合
    console.log('创建 activities 集合...')
    await db.collection('activities').add({
      data: {
        icon: '🎉',
        text: '系统初始化完成',
        createdAt: new Date()
      }
    }).catch(err => {
      if (err.errCode === -502005) {
        console.log('activities 集合已存在')
      } else {
        console.log('创建测试活动失败:', err)
      }
    })
    
    console.log('数据库集合初始化完成！')
    
    return {
      success: true,
      message: '数据库集合初始化完成'
    }
  } catch (error) {
    console.error('初始化数据库集合失败:', error)
    return {
      success: false,
      message: '初始化数据库集合失败',
      error: error.message
    }
  }
}
