import os

file_path = os.path.join(os.path.dirname(__file__), 'miniprogram', 'pages', 'coach', 'index', 'index.js')

with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

replacements = [
    ('\u5354\u2063\u608c\u6559\u7c89', '\u52a9\u7406\u6559\u7ec3'),
]

manual_replacements = {
    '\u5354\u2063\u608c\u6559\u7c89': '助理教练',
    '鍒濈骇鏁欑粌鍛?': '初级教练员',
    '涓級骇鏁欑粌鍛?': '中级教练员',
    '楂樼骇鏁欑粌鍛?': '高级教练员',
    '鏁欑粌棣栭〉': '教练首页',
    '鍔犺浇鏁版嵁澶辫触锛岃閲嶈瘯': '加载数据失败，请重试',
    '寰呬笂璇': '待上课',
    '杩涜涓': '进行中',
    '宸茬粨鏉': '已结束',
    '鏃堕棿寰呭畾': '时间待定',
    '璇剧▼寰呭畾': '课程待定',
    '鍦洪寰呭畾': '场馆待定',
    '鍛ㄦ棩': '周日',
    '鍛ㄤ竴': '周一',
    '鍛ㄤ簩': '周二',
    '鍛ㄤ笁': '周三',
    '鍛ㄥ洓': '周四',
    '鍛ㄤ簲': '周五',
    '鍛ㄥ叚': '周六',
    '褰撳墠璐﹀彿鏃犳潈闄': '当前账号无权限',
    '浼犳劅鍣ㄧ粍浠跺姛鑳界淮鎶や腑锛屾殏鏈紑鏀': '传感器组件功能维护中，暂未开放',
    '浠呮暀缁冩垨绠＄悊鍛樺彲鍙戝竷璇剧▼': '仅教练或管理员可发布课程',
    '绠＄悊鍛橀榾椤?': '管理员首页',
    '寰呭畾': '待定',
}

fixed_count = 0
for old_str, new_str in manual_replacements.items():
    if old_str in text:
        text = text.replace(old_str, new_str)
        fixed_count += 1
        print(f'  Fixed: {old_str} -> {new_str}')

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print(f'\nTotal replacements: {fixed_count}')
print('File saved successfully')
