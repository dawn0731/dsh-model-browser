# dsh-model-browser

DeepSeek Harness 网页端「模型选择」增强插件:

- **按品牌折叠**:把每个品牌(供应商)折叠成一个大类,默认只展开当前已选模型所属的品牌,点品牌头展开/收起,右侧显示模型数量。
- **搜索**:模型列表顶部加入搜索框,按「模型名 / 模型 id / 描述 / 品牌名」即时过滤,方便在海量模型里快速定位。

## 工作原理

内置的 `dsh-client-ui-model-selection` 插件已经注册了公共的 `modelDirectories`
服务,并在 `conversation.input.model`(single slot,priority 0)上渲染默认的模型
选择器。本插件用 **priority -1** 重新注册同一个 slot(槽位系统里 priority 最低者
渲染),从而整体接管该 UI,不改动内置插件代码;选择仍走同一个共享目录,和 `/model`
命令、会话状态完全一致。

## 安装

1. 把本包放到 profile 的 `node_modules/` 下(如 `~/.dsh/profiles/<profile>/node_modules/dsh-model-browser`)。
2. 在该 profile 的 `cordis.patch.yml` 里加入:

```yaml
- insert:
    - id: model-browser
      name: 'dsh-model-browser'
```

3. 重启 DSH。

## 卸载

从 `cordis.patch.yml` 删除对应 `insert` 条目,并删除 `node_modules/dsh-model-browser` 目录,重启即可恢复内置选择器。
