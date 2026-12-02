# 示例（会被拷进用户数据目录）

程序第一次启动时，会把这里的两个东西原样拷到：

```
%APPDATA%\my-game-screen-studio\extensions\
  themes\theme-sakura.json
  plugins\plugin-timestamp\
```

之后用户改的是拷贝过去的那份，**升级/重装不会覆盖**。

- `theme-sakura.json`：一个能用的浅色主题，改 `id` / `name` / `colors` 就成自己的。
- `plugin-timestamp/`：一个最小插件，注册两个按钮（返回时间戳、累计点击次数），
  并演示设置读写与「翻译 / 查词」API 的调用位置。

详细规范见项目里的 `docs/extensions-guide.md`。
