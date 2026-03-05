// app.js
App({
  onLaunch: function () {
    this.globalData = {
      // env 参数说明：
      // env 参数决定接下来小程序发起的云开发调用（wx.cloud.xxx）会请求到哪个云环境的资源
      // 此处请填入环境 ID, 环境 ID 可在微信开发者工具右上顶部工具栏点击云开发按钮打开获取
      env: "cloud1-5glhuj7965a4f888",
      // 学员打卡地理围栏配置（请按实际场地改为真实经纬度和范围）
      checkinGeoFence: {
        enabled: true,
        name: "训练场地",
        latitude: null,
        longitude: null,
        radiusMeters: 300,
      },
      // 微信订阅消息模板 ID 配置（在公众号/小程序后台获取）
      subscribeTemplates: {
        // 学员预约课表后，发送给教练的提醒模板
        scheduleBooking: "",
      },
    };
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上的基础库以使用云能力");
    } else {
      wx.cloud.init({
        env: this.globalData.env,
        traceUser: true,
      });
    }
  },
});
