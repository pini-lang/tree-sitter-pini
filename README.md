# tree-sitter-pini

Pini 语言的 tree-sitter 语法，供 Neovim 等编辑器的单文件能力使用：语法高亮、折叠、缩进与选区。类型检查、跨文件跳转与诊断以 `pini-bootstrap` 的编译器与 `pini-lsp` 为准，本仓只做展示层。

`grammar.js` 覆盖顶层声明、行首块头消歧、三种块维度与表达式/语句形态；`src/scanner.c` 维护缩进栈与字符串/插值模式栈，产出换行、缩进、反缩进、注释与字符串分片。

## 目录

| 路径 | 内容 |
| --- | --- |
| `grammar.js` | 语法规则，修改后运行 `tree-sitter generate` 刷新生成物 |
| `tree-sitter.json`、`package.json` | CLI 元数据与固定的 `tree-sitter-cli` 0.27.3 |
| `src/parser.c` 等 | 生成物入库；`.gitattributes` 标为 `linguist-generated` |
| `src/scanner.c` | 手写外部扫描器（C99），承载布局、注释与字符串分片 |
| `queries/` | reference 高亮查询，供 tree-sitter CLI 高亮与 nvim-treesitter 收录材料使用 |
| `test/corpus/` | 语法 corpus 测试（10 例） |
| `scripts/check-corpus.sh` | 合法语料无 ERROR 门禁 |
| `.github/workflows/ci.yml` | `test`（generate + corpus）与 `corpus`（拉取两仓语料）两道检查 |

## 开发

需要 Node.js、tree-sitter-cli 0.27.3 与 C 编译器。

```bash
tree-sitter generate                      # grammar.js → src/ 生成物
tree-sitter test                          # corpus 测试与查询校验
tree-sitter build --output parser/pini.so # 本地编译 parser，供 Neovim 挂载
PINI_BOOTSTRAP_DIR=../pini-bootstrap PINI_SWIFT_DIR=../pini-swift bash scripts/check-corpus.sh
```

语料门禁解析三组合法语料：13 个 `category = "legal"` 且 `kind = "pass"` 的 conformance 用例（26 个 `.pini`）、`pini-swift/examples` 的 70 个顶层示例与 `pini-bootstrap` 的 316 个 `.pini` 源文件，共 412 个；任一文件出现 ERROR 或 MISSING 即失败。两仓默认按脚本旁的兄弟目录定位，也可用环境变量指定。

生成物与 `grammar.js` 同提交；生成时保持 CLI 版本与平台一致，跨机器状态编号差异属已知现象。

注意  语法规则的权威来源是 `pini-bootstrap` 的 `packages/syntax`；语法改动与编译器解析器改动跨仓同轮配对提交。Neovim 侧接入在独立插件仓 `pini.nvim`，本仓 `queries/` 只放 reference 查询。
