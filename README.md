# 云开发 quickstart

这是云开发的快速启动指引，其中演示了如何上手使用云开发的三大基础能力：

- 数据库：一个既可在小程序前端操作，也能在云函数中读写的 JSON 文档型数据库
- 文件存储：在小程序前端直接上传/下载云端文件，在云开发控制台可视化管理
- 云函数：在云端运行的代码，微信私有协议天然鉴权，开发者只需编写业务逻辑代码

## 参考文档

- [云开发文档](https://developers.weixin.qq.com/miniprogram/dev/wxcloud/basis/getting-started.html)

## 课表预约微信提醒配置

学生预约课节后，项目支持给教练发送订阅消息提醒（同时保留站内通知）。

1. 在 `miniprogram/app.js` 配置模板 ID：`globalData.subscribeTemplates.scheduleBooking`
2. 在云函数 `quickstartFunctions` 环境变量配置：
   - `SCHEDULE_BOOKING_SUBSCRIBE_TEMPLATE_ID`：模板 ID
   - `SCHEDULE_BOOKING_SUBSCRIBE_PAGE`：跳转页面（可选，默认 `pages/coach/schedule/manage/manage`）
   - `SCHEDULE_BOOKING_SUBSCRIBE_KEY_MAP`：关键词映射 JSON（可选），示例：
     `{"studentName":"thing1","scheduleTime":"time2","courseTitle":"thing3","remark":"thing4"}`
3. 重新部署 `cloudfunctions/quickstartFunctions`
4. 教练端首页点击“微信提醒”完成订阅授权
