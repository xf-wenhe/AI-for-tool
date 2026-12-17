# 计算器外接模块

桌面客户端选择本目录中的 layout.json 加载模块。

模块使用与五子棋示例相同的 V1 外接模块格式。界面定义在 layout.json，受限脚本定义在 main.json。

支持加、减、乘、除、小数、正负切换、百分比、清空和清除当前输入。除数为零时显示错误提示。

重新生成模块文件时，在项目根目录运行：

    python tool/json_layout/generate_calculator_module.py

预检命令：

    python tool/json_layout/validate_module.py tool/json_layout/examples/modules/calculator/layout.json
