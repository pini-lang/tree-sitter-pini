# tree-sitter-pini

Pini 语言的 tree-sitter 语法，供 Neovim 等编辑器的单文件能力使用：语法高亮、折叠、缩进与选区。类型检查、跨文件跳转与诊断以 `pini-bootstrap` 的编译器与 `pini-lsp` 为准，本仓只做展示层。

当前为骨架：`grammar.js` 仅覆盖空白与两种行注释，声明、块维度与表达式规则待补齐；`src/scanner.c` 只含五个入口的空实现。

## 目录

| 路径 | 内容 |
| --- | --- |
| `grammar.js` | 语法规则，修改后运行 `tree-sitter generate` 刷新生成物 |
| `tree-sitter.json`、`package.json` | CLI 元数据与固定的 `tree-sitter-cli` 版本 |
| `src/parser.c` 等 | 生成物入库；`.gitattributes` 标为 `linguist-generated` |
| `src/scanner.c` | 手写外部扫描器（C99），承载缩进与块布局记号 |
| `queries/` | reference 查询，供 tree-sitter CLI 高亮与 nvim-treesitter 收录材料使用 |
| `test/corpus/` | 语法 corpus 测试 |

## 开发

需要 Node.js、tree-sitter-cli 0.27.3（或更新）与 C 编译器。

```bash
tree-sitter generate                      # grammar.js → src/ 生成物
tree-sitter test                          # corpus 测试
tree-sitter build --output parser/pini.so # 本地编译 parser，供 Neovim 挂载
```

生成物与 `grammar.js` 同提交；生成时保持 CLI 版本与平台一致，跨机器状态编号差异属已知现象。

注意  语法规则的权威来源是 `pini-bootstrap` 的 `packages/syntax`；语法改动与编译器解析器改动跨仓同轮配对提交。Neovim 侧接入在独立插件仓 `pini.nvim`，本仓 `queries/` 只放 reference 查询。
