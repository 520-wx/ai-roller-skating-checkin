Page({
  data: {
    studentInfo: {},
    checkins: [],
    selectedDate: '',
    startDate: '',
    endDate: ''
  },

  onLoad(options) {
    const studentId = options.id;
    this.initDate();
    this.loadStudentInfo(studentId);
    this.loadCheckins(studentId);
  },

  initDate() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const today = `${year}-${month}-${day}`;
    
    const startDate = `${year - 1}-${month}-${day}`;
    
    this.setData({
      selectedDate: today,
      startDate,
      endDate: today
    });
  },

  loadStudentInfo(studentId) {
    // 模拟从后端获取学生信息
    const studentInfo = {
      id: studentId,
      name: '张三',
      phone: '138****8888'
    };
    this.setData({ studentInfo });
  },

  loadCheckins(studentId) {
    // 模拟从后端获取打卡记录数据
    const checkins = [
      {
        id: '1',
        date: '2026-02-23',
        time: '08:30',
        status: 'completed',
        remark: ''
      },
      {
        id: '2',
        date: '2026-02-22',
        time: '08:45',
        status: 'completed',
        remark: '迟到15分钟'
      },
      {
        id: '3',
        date: '2026-02-21',
        time: '08:30',
        status: 'completed',
        remark: ''
      },
      {
        id: '4',
        date: '2026-02-20',
        time: '',
        status: 'unchecked',
        remark: ''
      }
    ];
    
    this.setData({ checkins });
  },

  bindDateChange(e) {
    this.setData({ selectedDate: e.detail.value });
    // 这里可以添加按日期筛选逻辑
  },

  addRemark(e) {
    const checkinId = e.currentTarget.dataset.id;
    // 模拟添加备注功能
    wx.showToast({ title: '添加备注功能开发中', icon: 'none' });
  },

  confirmAbnormal(e) {
    const checkinId = e.currentTarget.dataset.id;
    // 模拟确认异常打卡功能
    wx.showToast({ title: '确认异常功能开发中', icon: 'none' });
  }
});
