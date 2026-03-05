Page({
  data: {
    course: null
  },

  onLoad(options) {
    const courseId = options.id || '1';
    this.loadCourseDetail(courseId);
  },

  loadCourseDetail(courseId) {
    // 与列表页保持一致的本地课程数据（示例）
    const courses = [
      {
        id: '1',
        title: '轮滑基础入门课程',
        description: '适合零基础学员，学习基础站立、滑行、转弯和刹车等基本技巧。课程包含10课时，每课时90分钟。',
        price: 800,
        startTime: '2026-03-01',
        endTime: '2026-04-12',
        status: 'active',
        imageUrl: ''
      },
      {
        id: '2',
        title: '轮滑进阶技巧课程',
        description: '适合有一定基础的学员，学习跳跃、旋转等进阶技巧。课程包含8课时，每课时120分钟。',
        price: 1200,
        startTime: '2026-03-08',
        endTime: '2026-04-26',
        status: 'active',
        imageUrl: ''
      },
      {
        id: '3',
        title: '周末轮滑活动',
        description: '每周六下午组织的轮滑活动，包括自由滑行、技巧展示和交流分享。适合所有水平的学员。',
        price: 50,
        startTime: '2026-02-28',
        endTime: '2026-02-28',
        status: 'active',
        imageUrl: ''
      },
      {
        id: '4',
        title: '寒假轮滑训练营',
        description: '为期10天的密集训练，全面提升轮滑技能。包含住宿和餐饮。',
        price: 3000,
        startTime: '2026-01-20',
        endTime: '2026-01-29',
        status: 'ended',
        imageUrl: ''
      }
    ];

    const course = courses.find(item => item.id === courseId) || courses[0];

    this.setData({ course });
    wx.setNavigationBarTitle({
      title: course.title || '课程报名'
    });
  },

  handleEnrollSuccess(e) {
    const { courseId } = e.detail || {};
    console.log('enroll success for course', courseId);
  }
});

